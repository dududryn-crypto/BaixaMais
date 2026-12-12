import { z } from "zod";
import { sanitizeMultiline, sanitizeText } from "@/lib/security/sanitize";
import { runAiTask, FACTS_ONLY_RULES } from "./ai-runtime";
import { guardClaims } from "./deal-validator";
import type { PriceStats } from "./price-analyzer";

export interface EditorialFacts {
  productTitle: string;
  storeName: string;
  sourceDescription: string | null;
  condition: string | null;
  categoryOptions: string[];
  /** Resumo factual já calculado pelo sistema (ex.: "12% abaixo da mediana de 30 dias") */
  priceFacts: string[];
  stats: PriceStats | null;
}

const outputSchema = z.object({
  title: z.string().min(5).max(140),
  description: z.string().min(20).max(2000),
  summary: z.string().min(10).max(400),
  category: z.string().max(80).nullable(),
  tags: z.array(z.string().min(2).max(40)).max(8),
  highlights: z.array(z.string().min(3).max(160)).max(6),
});

export type EditorialDraft = z.infer<typeof outputSchema> & { removedClaims: string[] };

export function buildEditorialPrompt(f: EditorialFacts): string {
  return `DADOS:
- Título original do anúncio: ${f.productTitle}
- Loja: ${f.storeName}
- Condição: ${f.condition ?? "desconhecida"}
- Descrição do anúncio: ${f.sourceDescription ? f.sourceDescription.slice(0, 3000) : "desconhecida"}
- Fatos de preço calculados pelo sistema: ${f.priceFacts.length ? f.priceFacts.join("; ") : "nenhum"}
- Categorias disponíveis: ${f.categoryOptions.join(", ") || "nenhuma"}

TAREFA: prepare o conteúdo editorial de uma página de oferta.
Formato JSON:
{"title": "título comercial curto, sem preço", "description": "2 a 4 parágrafos objetivos sobre o produto, baseados só na descrição", "summary": "1 a 2 frases explicando por que pode valer a pena, baseado só nos fatos de preço", "category": "uma das categorias disponíveis ou null", "tags": ["..."], "highlights": ["destaques do produto presentes na descrição"]}`;
}

/** Pós-processa a saída: sanitiza, aplica o filtro de afirmações e restringe a categoria. */
export function finalizeEditorial(raw: z.infer<typeof outputSchema>, f: EditorialFacts): EditorialDraft {
  const removed: string[] = [];
  const clean = (s: string, multi = false) => {
    const g = guardClaims(multi ? sanitizeMultiline(s) : sanitizeText(s), f.stats);
    removed.push(...g.removed);
    return g.text;
  };
  const category = raw.category && f.categoryOptions.includes(raw.category) ? raw.category : null;
  return {
    title: clean(raw.title).slice(0, 140),
    description: clean(raw.description, true),
    summary: clean(raw.summary),
    category,
    tags: [...new Set(raw.tags.map((t) => sanitizeText(t).toLowerCase()).filter(Boolean))],
    highlights: raw.highlights.map((h) => clean(h)).filter((h) => h.length >= 3),
    removedClaims: [...new Set(removed)],
  };
}

export async function generateEditorial(f: EditorialFacts) {
  const res = await runAiTask({
    task: "EDITORIAL",
    system: `Você é editor de um site de ofertas que preza por informação honesta.\n${FACTS_ONLY_RULES}`,
    prompt: buildEditorialPrompt(f),
    schema: outputSchema,
    maxTokens: 1200,
  });
  return { draft: finalizeEditorial(res.data, f), model: res.model, provider: res.provider };
}
