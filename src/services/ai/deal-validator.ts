import type { DealAvailability } from "@prisma/client";
import { toCents, type DecimalLike } from "@/lib/utils/money";
import type { PriceStats } from "./price-analyzer";

/**
 * Regras que uma oferta precisa cumprir antes de ser publicada, e o filtro de
 * afirmações enganosas em textos (escritos por IA ou por humanos).
 */

export const PUBLIC_AVAILABILITY: DealAvailability[] = ["ACTIVE", "PRICE_CHANGED", "CHECK_PENDING"];
export const ENDED_AVAILABILITY: DealAvailability[] = ["OUT_OF_STOCK", "UNAVAILABLE", "EXPIRED", "PAUSED", "ERROR", "UNKNOWN"];

export interface PublishCheckInput {
  title: string;
  promotionalPrice: DecimalLike;
  originalPrice?: DecimalLike;
  affiliateLink: string | null | undefined;
  affiliateLinkValid: boolean;
  originalLink: string | null | undefined;
  availability: DealAvailability;
  priceConfirmedAt: Date | null;
  isDemo?: boolean;
}

export interface ValidationReport {
  ok: boolean;
  errors: string[];
  warnings: string[];
}

export function validateForPublish(d: PublishCheckInput, now = new Date()): ValidationReport {
  const errors: string[] = [];
  const warnings: string[] = [];
  const price = toCents(d.promotionalPrice);
  const original = toCents(d.originalPrice ?? null);

  if (!d.title || d.title.trim().length < 5) errors.push("Título muito curto.");
  if (price === null || price <= 0) errors.push("Preço atual inválido.");
  if (original !== null && price !== null && original <= price) errors.push("O preço anterior deve ser maior que o preço atual.");
  if (!d.originalLink) errors.push("Link original do produto ausente.");
  if (!d.isDemo) {
    if (!d.affiliateLink) errors.push("Link afiliado obrigatório para publicar.");
    else if (!d.affiliateLinkValid) errors.push("Link afiliado inválido.");
  }
  if (ENDED_AVAILABILITY.includes(d.availability) && d.availability !== "UNKNOWN") {
    errors.push(`Produto não está disponível (${d.availability}).`);
  }
  if (d.availability === "UNKNOWN") warnings.push("Disponibilidade ainda não conferida.");
  if (!d.priceConfirmedAt) warnings.push("Preço ainda não conferido pela equipe.");
  else if (now.getTime() - d.priceConfirmedAt.getTime() > 24 * 3600_000) warnings.push("Preço conferido há mais de 24 horas.");

  return { ok: errors.length === 0, errors, warnings };
}

export interface AutoPublishRules {
  minScore: number;
  minDiscount: number;
  minHistoryDays: number;
  maxPriceAgeMinutes: number;
}

export function validateForAutoPublish(
  d: PublishCheckInput & { score: number | null; falseDiscountSuspected: boolean; stats: PriceStats },
  rules: AutoPublishRules,
  now = new Date(),
): ValidationReport {
  const base = validateForPublish(d, now);
  const errors = [...base.errors];
  if (d.availability !== "ACTIVE") errors.push("Publicação automática exige disponibilidade ACTIVE confirmada.");
  if (!d.priceConfirmedAt || now.getTime() - d.priceConfirmedAt.getTime() > rules.maxPriceAgeMinutes * 60_000)
    errors.push("Preço não confirmado recentemente pela fonte.");
  if (d.score === null || d.score < rules.minScore) errors.push(`Pontuação abaixo do mínimo (${rules.minScore}).`);
  if (d.falseDiscountSuspected) errors.push("Suspeita de falso desconto.");
  if (d.stats.anomaly.suspected) errors.push("Anomalia de preço detectada.");
  if (d.stats.spanDays < rules.minHistoryDays) errors.push(`Histórico menor que ${rules.minHistoryDays} dias.`);
  const realDiscount = d.stats.vsMedianPercent !== null ? -d.stats.vsMedianPercent : null;
  if (realDiscount === null || realDiscount < rules.minDiscount) errors.push(`Desconto real abaixo de ${rules.minDiscount}%.`);
  return { ok: errors.length === 0, errors, warnings: base.warnings };
}

/**
 * Afirmações que só podem aparecer se os dados comprovarem.
 * Retorna o texto limpo e a lista do que foi removido.
 */
const CLAIMS: Array<{ pattern: RegExp; requires: (s: PriceStats | null) => boolean; label: string }> = [
  {
    pattern: /menor pre[çc]o (d[ae] )?(hist[óo]ria|j[áa] visto|de todos os tempos|ever)/gi,
    requires: () => false, // nunca: só sabemos o histórico que nós registramos
    label: "menor preço da história",
  },
  {
    pattern: /menor pre[çc]o registrado/gi,
    requires: (s) => Boolean(s?.isLowestRecorded),
    label: "menor preço registrado",
  },
  { pattern: /[úu]ltimas? unidades?/gi, requires: () => false, label: "últimas unidades" },
  { pattern: /frete gr[áa]tis/gi, requires: () => false, label: "frete grátis" },
  { pattern: /(s[óo] hoje|acaba (hoje|em \d+ ?h))/gi, requires: () => false, label: "urgência sem prazo confirmado" },
  { pattern: /pre[çc]o (nunca|jamais) visto/gi, requires: () => false, label: "preço nunca visto" },
];

export function guardClaims(text: string, stats: PriceStats | null): { text: string; removed: string[] } {
  const removed: string[] = [];
  let out = text;
  for (const c of CLAIMS) {
    c.pattern.lastIndex = 0;
    if (c.pattern.test(out) && !c.requires(stats)) {
      removed.push(c.label);
      c.pattern.lastIndex = 0;
      out = out.replace(c.pattern, "");
    }
  }
  // Remove valores em R$ escritos pela IA — preços exibidos vêm sempre do banco.
  if (/R\$\s?\d/.test(out)) {
    removed.push("valores monetários no texto");
    out = out.replace(/R\$\s?[\d.,]+/g, "");
  }
  out = out.replace(/[ \t]{2,}/g, " ").replace(/\s+([.,!?;:])/g, "$1").trim();
  return { text: out, removed };
}
