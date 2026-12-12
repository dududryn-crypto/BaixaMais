import { z } from "zod";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";

/**
 * Configurações administráveis, persistidas na tabela Setting (chave -> JSON).
 * Cada chave tem esquema e valor padrão. Valores inválidos no banco caem no padrão.
 * Chaves de API NUNCA ficam aqui — apenas em variáveis de ambiente do servidor.
 */
export const settingsSchema = {
  /** Liga a IA; sem chave configurada ela simplesmente não é chamada */
  "ai.enabled": z.boolean().default(true),
  "ai.provider": z.enum(["openai", "anthropic"]).default("openai"),
  "ai.model": z.string().max(100).default(""),
  /** Limite mensal de gasto estimado (USD). 0 = sem IA paga. */
  "ai.monthlyBudgetUsd": z.number().min(0).max(100000).default(10),
  /** Preço por milhão de tokens, conforme a tabela vigente do fornecedor (preencha no painel). */
  "ai.inputCostPerMTokUsd": z.number().min(0).nullable().default(null),
  "ai.outputCostPerMTokUsd": z.number().min(0).nullable().default(null),

  "radar.enabled": z.boolean().default(false),
  "radar.minScore": z.number().int().min(0).max(100).default(50),
  "radar.minDiscount": z.number().int().min(0).max(95).default(10),
  "radar.maxRequestsPerMinute": z.number().int().min(1).max(600).default(30),
  "radar.monitoredCategoryIds": z.array(z.string()).default([]),

  "monitoring.enabled": z.boolean().default(true),
  "monitoring.intervalMinutes": z.number().int().min(10).max(1440).default(30),
  /** Tempo mínimo entre a 1ª observação negativa e a confirmação */
  "monitoring.confirmDelayMinutes": z.number().int().min(5).max(720).default(30),
  "monitoring.failuresBeforeCheckPending": z.number().int().min(1).max(50).default(3),
  /** Falhas consecutivas de consulta até marcar ERRO (oferta sai do feed, mas não é encerrada) */
  "monitoring.failuresBeforeError": z.number().int().min(2).max(200).default(6),
  /** Reativar automaticamente ofertas que voltarem a ser válidas (com confirmação) */
  "monitoring.autoReactivate": z.boolean().default(true),

  /** Importação por link: análise com IA e publicação automática (se as regras de publicação forem atendidas) */
  "import.autoAnalyze": z.boolean().default(true),
  "import.autoPublish": z.boolean().default(true),
  "images.storeLocally": z.boolean().default(true),

  /** Comunidade: comentários e reações dos visitantes */
  "community.enabled": z.boolean().default(true),
  /** PRE = comentário só aparece após aprovação; POST = aparece na hora (links sempre vão para moderação) */
  "community.moderation": z.enum(["PRE", "POST"]).default("PRE"),
  /** Link do grupo/comunidade do WhatsApp (convite). Vazio = não mostra o convite nem a bolinha */
  "community.whatsappGroupUrl": z
    .string()
    .trim()
    .max(500)
    .default("")
    .refine((v) => v === "" || /^https:\/\/\S+$/i.test(v), "Use um link completo, começando com https://"),
  /** Mostrar a bolinha flutuante do WhatsApp no canto da tela */
  "community.whatsappBubble": z.boolean().default(true),

  /** Contas e listas: queda mínima (%) do preço salvo para avisar o usuário */
  "lists.minDropPct": z.number().int().min(1).max(90).default(5),
  /** Permite que visitantes criem conta no site (carrinho/lista de desejos sincronizados) */
  "accounts.signupEnabled": z.boolean().default(true),

  /** Afiliados: o que fazer quando a loja não tem integração ativa (ou a conversão falha) */
  "affiliate.fallback": z.enum(["BLOCK", "REVIEW", "ORIGINAL"]).default("REVIEW"),

  /** Curadoria automática (regras + IA como apoio) */
  "curation.enabled": z.boolean().default(true),
  "curation.useAi": z.boolean().default(true),
  /** Pontuação mínima para aprovar; abaixo de rejectBelow é recusada; no meio vai para revisão */
  "curation.approveMin": z.number().int().min(0).max(100).default(70),
  "curation.rejectBelow": z.number().int().min(0).max(100).default(30),
  /** Permite publicar sem percentual de desconto quando o desconto não pode ser comprovado */
  "curation.allowUnverifiedDiscount": z.boolean().default(false),
  /** Aumento de preço (%) que torna a oferta incompatível e a suspende */
  "curation.maxPriceIncreasePct": z.number().int().min(1).max(100).default(10),
  /** Publicar automaticamente ofertas aprovadas pela curadoria (WhatsApp e importação) */
  "curation.autoPublish": z.boolean().default(false),
  /** Pesos da pontuação de qualidade (0–10 cada; o total é normalizado para 0–100) */
  "curation.weights": z
    .object({
      link: z.number().min(0).max(10),
      dataConfidence: z.number().min(0).max(10),
      priceVerified: z.number().min(0).max(10),
      availability: z.number().min(0).max(10),
      discount: z.number().min(0).max(10),
      history: z.number().min(0).max(10),
      source: z.number().min(0).max(10),
      coupon: z.number().min(0).max(10),
      completeness: z.number().min(0).max(10),
      uniqueness: z.number().min(0).max(10),
      media: z.number().min(0).max(10),
    })
    .default({ link: 8, dataConfidence: 8, priceVerified: 8, availability: 8, discount: 9, history: 7, source: 6, coupon: 2, completeness: 5, uniqueness: 6, media: 3 }),

  /** WhatsApp (Evolution API): receber links de ofertas */
  "whatsapp.enabled": z.boolean().default(false),
  /** Números/JIDs autorizados a enviar links (vazio = ninguém). Ex.: 5511999999999 */
  "whatsapp.allowedSenders": z.array(z.string().max(80)).default([]),
  /** Aceitar mensagens enviadas pelo próprio número conectado (fromMe) */
  "whatsapp.acceptFromMe": z.boolean().default(true),
  /** Só grupos: mensagens diretas (conversas individuais) são ignoradas e nem gravadas */
  "whatsapp.groupsOnly": z.boolean().default(true),
  /** Grupos novos que o número conectado participar já entram monitorados na Central */
  "whatsapp.autoMonitorGroups": z.boolean().default(true),
  /** Central de Ofertas: usar IA para interpretar mensagens de grupos (sem IA, só as regras) */
  "whatsapp.captureUseAi": z.boolean().default(true),
  /** Só entram ofertas lançadas agora: mensagens mais antigas que isto (minutos) são ignoradas */
  "whatsapp.captureMaxAgeMinutes": z.number().int().min(5).max(1440).default(30),
  /** Modelo barato e rápido só para ler as ofertas dos grupos (o resto do site usa o modelo geral) */
  "whatsapp.aiModel": z.string().max(100).default("gpt-5.4-nano"),
  /** Central: lojas aceitas (nomes de STORE_HINTS). Vazio = todas */
  "whatsapp.captureStores": z.array(z.string().max(60)).max(50).default(["Mercado Livre", "Magalu", "Amazon", "Shopee"]),
  /** Abaixo desta confiança (0–100) a captura entra como "Revisar" */
  "whatsapp.captureMinConfidence": z.number().int().min(0).max(100).default(50),
  /** Responder no WhatsApp com o resultado (requer EVOLUTION_API_URL/KEY/INSTANCE) */
  "whatsapp.reply": z.boolean().default(false),

  "publish.mode": z.enum(["MANUAL", "AUTO"]).default("MANUAL"),
  "publish.autoMinScore": z.number().int().min(0).max(100).default(80),
  "publish.autoMinDiscount": z.number().int().min(0).max(95).default(15),
  "publish.autoMinHistoryDays": z.number().int().min(0).max(365).default(7),
  "publish.maxPriceAgeMinutes": z.number().int().min(5).max(1440).default(60),
} as const;

export type SettingKey = keyof typeof settingsSchema;
export type SettingValue<K extends SettingKey> = z.infer<(typeof settingsSchema)[K]>;
export type AllSettings = { [K in SettingKey]: SettingValue<K> };

export function defaultSettings(): AllSettings {
  const out: Record<string, unknown> = {};
  for (const [k, schema] of Object.entries(settingsSchema)) out[k] = schema.parse(undefined);
  return out as AllSettings;
}

export async function getSettings(): Promise<AllSettings> {
  const rows = await prisma.setting.findMany();
  const out = defaultSettings() as Record<string, unknown>;
  for (const row of rows) {
    const schema = settingsSchema[row.key as SettingKey];
    if (!schema) continue;
    const parsed = schema.safeParse(row.value);
    if (parsed.success) out[row.key] = parsed.data;
  }
  return out as AllSettings;
}

export async function getSetting<K extends SettingKey>(key: K): Promise<SettingValue<K>> {
  const row = await prisma.setting.findUnique({ where: { key } });
  const schema = settingsSchema[key];
  const parsed = schema.safeParse(row?.value);
  return (parsed.success ? parsed.data : schema.parse(undefined)) as SettingValue<K>;
}

export async function setSettings(values: Partial<AllSettings>): Promise<void> {
  const ops = Object.entries(values).map(([key, value]) => {
    const schema = settingsSchema[key as SettingKey];
    if (!schema) throw new Error(`Configuração desconhecida: ${key}`);
    const parsed = schema.parse(value);
    const v = parsed === null ? Prisma.JsonNull : (parsed as Prisma.InputJsonValue);
    return prisma.setting.upsert({ where: { key }, create: { key, value: v }, update: { value: v } });
  });
  await prisma.$transaction(ops);
}
