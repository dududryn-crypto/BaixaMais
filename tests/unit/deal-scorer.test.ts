import { describe, expect, it } from "vitest";
import { scoreDeal, type ScoreInput } from "@/services/ai/deal-scorer";
import { analyzePriceHistory } from "@/services/ai/price-analyzer";

const day = (n: number) => new Date(Date.UTC(2026, 0, 1 + n));
const hist = (prices: number[]) => prices.map((p, i) => ({ price: String(p), recordedAt: day(i * 4) }));

const base = (over: Partial<ScoreInput>): ScoreInput => ({
  currentPrice: "100",
  referencePrice: null,
  referenceConfidence: "UNAVAILABLE",
  stats: analyzePriceHistory([], "100"),
  availability: "ACTIVE",
  availabilityConfidence: "CONFIRMED",
  soldQuantity: null,
  listing: { picturesCount: 4, hasDescription: true, condition: "new" },
  relevant: true,
  ...over,
});

describe("pontuação de oportunidades", () => {
  it("sem histórico nem referência = dados insuficientes", () => {
    const r = scoreDeal(base({}));
    expect(r.rating).toBe("INSUFFICIENT_DATA");
    expect(r.insufficientData).toBe(true);
  });
  it("desconto alto declarado SEM histórico nunca passa de moderada", () => {
    const r = scoreDeal(base({ currentPrice: "50", referencePrice: "200", referenceConfidence: "APPROXIMATE", stats: analyzePriceHistory([], "50"), soldQuantity: 5000 }));
    expect(["MODERATE", "LOW"]).toContain(r.rating);
  });
  it("preço bem abaixo da mediana histórica pontua alto e explica fatores", () => {
    const stats = analyzePriceHistory(hist([200, 200, 210, 195, 205, 140]), "140");
    const r = scoreDeal(base({ currentPrice: "140", referencePrice: "200", referenceConfidence: "APPROXIMATE", stats, soldQuantity: 1500 }));
    expect(r.score).toBeGreaterThanOrEqual(75);
    expect(r.rating).toBe("EXCELLENT");
    expect(r.factors.find((f) => f.key === "history")!.points).toBe(40);
    expect(r.factors.reduce((a, f) => a + f.max, 0)).toBe(100);
  });
  it("detecta falso desconto quando o 'de' não bate com o histórico", () => {
    const stats = analyzePriceHistory(hist([100, 100, 102, 99, 100]), "100");
    const r = scoreDeal(base({ currentPrice: "100", referencePrice: "180", referenceConfidence: "APPROXIMATE", stats }));
    expect(r.falseDiscountSuspected).toBe(true);
    expect(r.score).toBeLessThanOrEqual(35);
  });
  it("indisponível perde pontos de disponibilidade", () => {
    const r = scoreDeal(base({ availability: "OUT_OF_STOCK" }));
    expect(r.factors.find((f) => f.key === "availability")!.points).toBe(0);
  });
});
