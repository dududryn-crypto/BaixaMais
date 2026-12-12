import type { AiTask } from "@prisma/client";
import { Prisma } from "@prisma/client";
import type { z } from "zod";
import { prisma } from "@/lib/db/prisma";
import { getSettings } from "@/services/settings/settings";
import { AiError, createAiProvider, extractJson, type AiCompletionRequest, type AiProvider } from "./ai-provider";

/**
 * Executor central de tarefas de IA:
 * - respeita o liga/desliga e o limite mensal de gasto;
 * - registra consumo (modelo, tokens, custo estimado) em AiUsage;
 * - valida a saída com Zod (saída fora do formato = erro, nunca "chute").
 */

export function estimateCostUsd(
  inputTokens: number,
  outputTokens: number,
  inputPerMTok: number | null,
  outputPerMTok: number | null,
): number | null {
  if (inputPerMTok === null || outputPerMTok === null) return null;
  return (inputTokens / 1_000_000) * inputPerMTok + (outputTokens / 1_000_000) * outputPerMTok;
}

export async function monthSpendUsd(now = new Date()): Promise<number> {
  const start = new Date(now.getFullYear(), now.getMonth(), 1);
  const agg = await prisma.aiUsage.aggregate({
    where: { createdAt: { gte: start } },
    _sum: { estimatedCostUsd: true },
  });
  return Number(agg._sum.estimatedCostUsd ?? 0);
}

export interface AiRunOptions<T> {
  task: AiTask;
  system: string;
  prompt: string;
  schema: z.ZodType<T>;
  /** JSON Schema enviado ao provedor (Structured Outputs). A validação final é sempre o Zod. */
  jsonSchema?: { name: string; schema: Record<string, unknown> };
  maxTokens?: number;
  provider?: AiProvider;
  images?: AiCompletionRequest["images"];
  /** Modelo só para esta tarefa (ex.: nano para a Central WhatsApp) */
  model?: string;
}

/** Modelo efetivo: configuração do painel > variável do provedor (OPENAI_MODEL / AI_MODEL). */
export function resolveModel(provider: string, configured: string): string {
  if (configured) return configured;
  if (provider === "openai") return process.env.OPENAI_MODEL || "";
  return process.env.AI_MODEL || "";
}

export async function aiStatus() {
  const s = await getSettings();
  const provider = createAiProvider(s["ai.provider"]);
  const model = resolveModel(provider.name, s["ai.model"]);
  return {
    enabled: s["ai.enabled"],
    configured: provider.isConfigured() && Boolean(model),
    provider: provider.name,
    model,
    budgetUsd: s["ai.monthlyBudgetUsd"],
    spentUsd: await monthSpendUsd(),
    costKnown: s["ai.inputCostPerMTokUsd"] !== null && s["ai.outputCostPerMTokUsd"] !== null,
  };
}

export async function runAiTask<T>(opts: AiRunOptions<T>): Promise<{ data: T; model: string; provider: string }> {
  const s = await getSettings();
  if (!s["ai.enabled"]) throw new AiError("disabled", "IA desativada nas configurações.");
  const provider = opts.provider ?? createAiProvider(s["ai.provider"]);
  const model = opts.model?.trim() || resolveModel(provider.name, s["ai.model"]);
  if (!provider.isConfigured() || !model) throw new AiError("not_configured", "Provedor ou modelo de IA não configurado.");

  const spent = await monthSpendUsd();
  if (spent >= s["ai.monthlyBudgetUsd"]) {
    throw new AiError("budget_exceeded", `Limite mensal de IA atingido (US$ ${spent.toFixed(2)} de US$ ${s["ai.monthlyBudgetUsd"]}).`);
  }

  let usage = { inputTokens: 0, outputTokens: 0 };
  let usedModel = model;
  try {
    const res = await provider.complete({
      model,
      system: opts.system,
      messages: [{ role: "user", content: opts.prompt }],
      maxTokens: opts.maxTokens ?? 800,
      jsonSchema: opts.jsonSchema,
      images: opts.images,
    });
    usage = res.usage;
    usedModel = res.model;
    const parsed = opts.schema.safeParse(extractJson(res.text));
    if (!parsed.success) throw new AiError("invalid_output", "Saída da IA fora do formato esperado.");
    await logUsage(opts.task, provider.name, usedModel, usage, s, true, null);
    return { data: parsed.data, model: usedModel, provider: provider.name };
  } catch (e) {
    await logUsage(opts.task, provider.name, usedModel, usage, s, false, (e as Error).message);
    throw e instanceof AiError ? e : new AiError("provider_error", (e as Error).message);
  }
}

async function logUsage(
  task: AiTask,
  provider: string,
  model: string,
  usage: { inputTokens: number; outputTokens: number },
  s: Awaited<ReturnType<typeof getSettings>>,
  success: boolean,
  errorMessage: string | null,
) {
  const cost = estimateCostUsd(usage.inputTokens, usage.outputTokens, s["ai.inputCostPerMTokUsd"], s["ai.outputCostPerMTokUsd"]);
  await prisma.aiUsage
    .create({
      data: {
        task,
        provider,
        model,
        inputTokens: usage.inputTokens,
        outputTokens: usage.outputTokens,
        estimatedCostUsd: cost === null ? null : new Prisma.Decimal(cost.toFixed(6)),
        success,
        errorMessage: errorMessage?.slice(0, 500) ?? null,
      },
    })
    .catch((err) => console.error("[ai] falha ao registrar uso", err));
}

/** Instrução comum a todas as tarefas: a IA não pode inventar fatos. */
export const FACTS_ONLY_RULES = `Regras obrigatórias:
- Use SOMENTE os fatos fornecidos no bloco DADOS. Não invente preços, estoque, descontos, frete, prazos, especificações ou avaliações.
- Se um dado estiver marcado como "desconhecido", trate-o como desconhecido; nunca o transforme em fato.
- Não escreva valores em R$ nem percentuais de desconto no texto; esses números são exibidos pelo sistema.
- Não use expressões como "menor preço da história", "últimas unidades", "só hoje" ou "frete grátis".
- Escreva em português do Brasil, tom natural e objetivo.
- Responda APENAS com um objeto JSON válido no formato pedido.`;
