import type { DataConfidence, DealAvailability, ScoreRating } from "@prisma/client";
import { discountPercent, toCents, type DecimalLike } from "@/lib/utils/money";
import type { PriceStats } from "./price-analyzer";

/**
 * Pontuação de oportunidade (0–100), determinística e explicável.
 * O histórico de preços é o fator de maior peso. Um desconto "de/por" alto,
 * sem histórico que o confirme, NUNCA gera classificação acima de "moderada".
 */

export interface ScoreInput {
  currentPrice: DecimalLike;
  referencePrice?: DecimalLike;
  referenceConfidence: DataConfidence;
  stats: PriceStats;
  availability: DealAvailability;
  availabilityConfidence: DataConfidence;
  /** Vendas informadas pela fonte (aproximadas); null = desconhecido */
  soldQuantity?: number | null;
  listing: { picturesCount: number; hasDescription: boolean; condition: string | null };
  /** Produto pertence a uma categoria monitorada/relevante */
  relevant: boolean;
}

export interface ScoreFactor {
  key: string;
  label: string;
  points: number;
  max: number;
  detail: string;
}

export interface ScoreResult {
  score: number;
  rating: ScoreRating;
  factors: ScoreFactor[];
  statedDiscount: number | null;
  realDiscountVsMedian: number | null;
  falseDiscountSuspected: boolean;
  falseDiscountReason: string | null;
  insufficientData: boolean;
}

export const RATING_LABEL: Record<ScoreRating, string> = {
  EXCELLENT: "Excelente oportunidade",
  GOOD: "Boa oportunidade",
  MODERATE: "Oportunidade moderada",
  LOW: "Pouco atrativa",
  INSUFFICIENT_DATA: "Dados insuficientes",
};

const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n));

export function scoreDeal(input: ScoreInput): ScoreResult {
  const factors: ScoreFactor[] = [];
  const current = toCents(input.currentPrice);
  const stated =
    input.referenceConfidence === "CONFIRMED" || input.referenceConfidence === "APPROXIMATE"
      ? discountPercent(input.referencePrice ?? null, input.currentPrice)
      : null;
  const { stats } = input;
  const realVsMedian = stats.sufficient && stats.vsMedianPercent !== null ? -stats.vsMedianPercent : null;

  // 1) Desconto real vs histórico (peso 40)
  if (stats.sufficient && realVsMedian !== null) {
    const pts = clamp(Math.round((realVsMedian / 30) * 40), 0, 40);
    factors.push({
      key: "history",
      label: "Desconto real vs. histórico",
      points: pts,
      max: 40,
      detail:
        realVsMedian > 0
          ? `${realVsMedian.toFixed(1)}% abaixo da mediana de ${stats.points} registros em ${stats.spanDays} dias.`
          : `Preço ${Math.abs(realVsMedian).toFixed(1)}% acima ou igual à mediana histórica.`,
    });
  } else {
    factors.push({
      key: "history",
      label: "Desconto real vs. histórico",
      points: 0,
      max: 40,
      detail: `Histórico insuficiente (${stats.points} registros, ${stats.spanDays} dias). Mínimo: 3 registros em 7 dias.`,
    });
  }

  // 2) Mínimo histórico (peso 10)
  factors.push({
    key: "lowest",
    label: "Menor preço registrado",
    points: stats.isLowestRecorded ? 10 : 0,
    max: 10,
    detail: stats.isLowestRecorded ? "Igual ou abaixo do menor preço que registramos." : "Não é o menor preço registrado (ou histórico insuficiente).",
  });

  // 3) Desconto informado pela loja (peso 10 — propositalmente baixo)
  factors.push({
    key: "stated",
    label: "Desconto informado pela loja",
    points: stated ? clamp(Math.round((stated / 50) * 10), 0, 10) : 0,
    max: 10,
    detail: stated ? `${stated.toFixed(0)}% sobre o preço "de" informado.` : "A loja não informou preço anterior confiável.",
  });

  // 4) Disponibilidade (peso 15)
  const availPts =
    input.availability === "ACTIVE" ? (input.availabilityConfidence === "CONFIRMED" ? 15 : 10) : input.availability === "PRICE_CHANGED" ? 8 : 0;
  factors.push({
    key: "availability",
    label: "Disponibilidade",
    points: availPts,
    max: 15,
    detail: input.availability === "ACTIVE" ? "Disponível para compra." : `Situação: ${input.availability}.`,
  });

  // 5) Popularidade (peso 10) — apenas se houver dado
  const sold = input.soldQuantity;
  factors.push({
    key: "popularity",
    label: "Popularidade",
    points: sold == null ? 0 : sold >= 1000 ? 10 : sold >= 100 ? 7 : sold >= 10 ? 4 : 1,
    max: 10,
    detail: sold == null ? "Sem dado confiável de vendas." : `Aprox. ${sold} vendidos (dado aproximado da fonte).`,
  });

  // 6) Qualidade do anúncio (peso 8)
  const q =
    (input.listing.picturesCount >= 3 ? 3 : input.listing.picturesCount > 0 ? 1 : 0) +
    (input.listing.hasDescription ? 3 : 0) +
    (input.listing.condition === "new" ? 2 : 0);
  factors.push({
    key: "listing",
    label: "Qualidade do anúncio",
    points: q,
    max: 8,
    detail: `${input.listing.picturesCount} fotos, ${input.listing.hasDescription ? "com" : "sem"} descrição, condição: ${input.listing.condition ?? "não informada"}.`,
  });

  // 7) Relevância (peso 4) e confiança dos dados (peso 3)
  factors.push({
    key: "relevance",
    label: "Relevância",
    points: input.relevant ? 4 : 1,
    max: 4,
    detail: input.relevant ? "Categoria monitorada." : "Fora das categorias monitoradas.",
  });
  const confPts = current !== null && input.availabilityConfidence === "CONFIRMED" ? 3 : 1;
  factors.push({
    key: "confidence",
    label: "Confiança dos dados",
    points: confPts,
    max: 3,
    detail: confPts === 3 ? "Preço e disponibilidade conferidos." : "Parte dos dados é aproximada ou ausente.",
  });

  // Falso desconto
  let falseDiscountSuspected = false;
  let falseDiscountReason: string | null = null;
  if (stated !== null && stated >= 15 && stats.sufficient) {
    const med = toCents(stats.median);
    const max = toCents(stats.max);
    const ref = toCents(input.referencePrice ?? null);
    if (med !== null && current !== null && current >= med * 0.98) {
      falseDiscountSuspected = true;
      falseDiscountReason = `A loja anuncia ${stated.toFixed(0)}% de desconto, mas o preço atual não está abaixo da mediana histórica.`;
    } else if (ref !== null && max !== null && ref > max * 1.15) {
      falseDiscountSuspected = true;
      falseDiscountReason = "O preço 'de' informado é bem maior que qualquer preço que registramos.";
    }
  }

  let score = clamp(factors.reduce((a, f) => a + f.points, 0), 0, 100);
  if (falseDiscountSuspected) score = Math.min(score, 35);
  if (stats.anomaly.suspected) score = Math.min(score, 50);

  const insufficientData = !stats.sufficient && stated === null;
  let rating: ScoreRating;
  if (insufficientData || current === null) rating = "INSUFFICIENT_DATA";
  else if (score >= 75) rating = "EXCELLENT";
  else if (score >= 55) rating = "GOOD";
  else if (score >= 35) rating = "MODERATE";
  else rating = "LOW";

  // Sem histórico suficiente, nunca acima de "moderada"
  if (!stats.sufficient && (rating === "EXCELLENT" || rating === "GOOD")) rating = "MODERATE";

  return {
    score,
    rating,
    factors,
    statedDiscount: stated,
    realDiscountVsMedian: realVsMedian,
    falseDiscountSuspected,
    falseDiscountReason,
    insufficientData,
  };
}
