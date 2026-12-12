import { centsToDecimalString, toCents, type DecimalLike } from "@/lib/utils/money";

/**
 * Análise determinística do histórico de preços. Não usa IA e não inventa dados:
 * com poucos pontos, os indicadores ficam `null` e `sufficient` = false.
 */

export interface PricePoint {
  price: DecimalLike;
  recordedAt: Date;
  /** true quando a fonte informou explicitamente preço promocional */
  isPromotional?: boolean;
}

export interface PriceStats {
  points: number;
  spanDays: number;
  current: string | null;
  min: string | null;
  max: string | null;
  average: string | null;
  median: string | null;
  /** Variação do preço atual vs. o registro anterior (%) */
  changeFromPreviousPercent: number | null;
  /** Diferença do preço atual vs. mediana histórica (%; negativo = mais barato) */
  vsMedianPercent: number | null;
  lastUpdatedAt: Date | null;
  minRecordedAt: Date | null;
  isLowestRecorded: boolean;
  promotionalPoints: number;
  regularPoints: number;
  /** Histórico suficiente para afirmar algo comparativo */
  sufficient: boolean;
  anomaly: { suspected: boolean; reason: string | null };
}

export const HISTORY_MIN_POINTS = 3;
export const HISTORY_MIN_SPAN_DAYS = 7;

function median(sorted: number[]): number {
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid]! : Math.round((sorted[mid - 1]! + sorted[mid]!) / 2);
}

export function analyzePriceHistory(history: PricePoint[], currentPrice?: DecimalLike): PriceStats {
  const pts = history
    .map((p) => ({ cents: toCents(p.price), at: new Date(p.recordedAt), promo: Boolean(p.isPromotional) }))
    .filter((p): p is { cents: number; at: Date; promo: boolean } => p.cents !== null && p.cents > 0)
    .sort((a, b) => a.at.getTime() - b.at.getTime());

  const currentCents = toCents(currentPrice ?? null) ?? pts.at(-1)?.cents ?? null;

  const empty: PriceStats = {
    points: pts.length,
    spanDays: 0,
    current: currentCents !== null ? centsToDecimalString(currentCents) : null,
    min: null,
    max: null,
    average: null,
    median: null,
    changeFromPreviousPercent: null,
    vsMedianPercent: null,
    lastUpdatedAt: pts.at(-1)?.at ?? null,
    minRecordedAt: null,
    isLowestRecorded: false,
    promotionalPoints: pts.filter((p) => p.promo).length,
    regularPoints: pts.filter((p) => !p.promo).length,
    sufficient: false,
    anomaly: { suspected: false, reason: null },
  };
  if (pts.length === 0) return empty;

  const values = pts.map((p) => p.cents);
  const sorted = [...values].sort((a, b) => a - b);
  const minCents = sorted[0]!;
  const maxCents = sorted.at(-1)!;
  const avg = Math.round(values.reduce((a, b) => a + b, 0) / values.length);
  const med = median(sorted);
  const spanDays = (pts.at(-1)!.at.getTime() - pts[0]!.at.getTime()) / 86_400_000;
  const sufficient = pts.length >= HISTORY_MIN_POINTS && spanDays >= HISTORY_MIN_SPAN_DAYS;

  const prev = pts.length >= 2 ? pts.at(-2)!.cents : null;
  const changeFromPrevious =
    prev && currentCents !== null ? Math.round(((currentCents - prev) / prev) * 10000) / 100 : null;

  const vsMedian = currentCents !== null && med > 0 ? Math.round(((currentCents - med) / med) * 10000) / 100 : null;

  // Anomalia: preço muito abaixo da mediana (possível erro de preço) ou salto brusco
  let anomaly: PriceStats["anomaly"] = { suspected: false, reason: null };
  if (sufficient && currentCents !== null && currentCents < med * 0.35) {
    anomaly = { suspected: true, reason: "Preço atual mais de 65% abaixo da mediana histórica — possível erro de preço." };
  } else if (changeFromPrevious !== null && Math.abs(changeFromPrevious) >= 60) {
    anomaly = { suspected: true, reason: `Variação brusca de ${changeFromPrevious.toFixed(0)}% desde a última leitura.` };
  }

  const minPoint = pts.find((p) => p.cents === minCents)!;
  return {
    ...empty,
    spanDays: Math.round(spanDays * 10) / 10,
    min: centsToDecimalString(minCents),
    max: centsToDecimalString(maxCents),
    average: centsToDecimalString(avg),
    median: centsToDecimalString(med),
    changeFromPreviousPercent: changeFromPrevious,
    vsMedianPercent: vsMedian,
    minRecordedAt: minPoint.at,
    // Só afirmamos "menor preço registrado" com histórico suficiente
    isLowestRecorded: sufficient && currentCents !== null && currentCents <= minCents,
    sufficient,
    anomaly,
  };
}
