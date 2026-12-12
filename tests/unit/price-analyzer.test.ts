import { describe, expect, it } from "vitest";
import { analyzePriceHistory } from "@/services/ai/price-analyzer";

const day = (n: number) => new Date(Date.UTC(2026, 0, 1 + n));

describe("análise de histórico", () => {
  it("sem dados não afirma nada", () => {
    const s = analyzePriceHistory([], "100");
    expect(s.sufficient).toBe(false);
    expect(s.min).toBeNull();
    expect(s.isLowestRecorded).toBe(false);
  });
  it("poucos pontos = insuficiente, mesmo com preço baixo", () => {
    const s = analyzePriceHistory([{ price: "200", recordedAt: day(0) }, { price: "100", recordedAt: day(1) }], "100");
    expect(s.sufficient).toBe(false);
    expect(s.isLowestRecorded).toBe(false);
  });
  it("calcula estatísticas com histórico suficiente", () => {
    const pts = [200, 210, 190, 205, 150].map((p, i) => ({ price: String(p), recordedAt: day(i * 3) }));
    const s = analyzePriceHistory(pts, "150");
    expect(s.sufficient).toBe(true);
    expect(s.min).toBe("150.00");
    expect(s.max).toBe("210.00");
    expect(s.median).toBe("200.00");
    expect(s.vsMedianPercent).toBe(-25);
    expect(s.isLowestRecorded).toBe(true);
    expect(s.spanDays).toBe(12);
  });
  it("detecta anomalia de preço", () => {
    const pts = [1000, 1000, 1000, 1000].map((p, i) => ({ price: String(p), recordedAt: day(i * 5) }));
    const s = analyzePriceHistory([...pts, { price: "99", recordedAt: day(25) }], "99");
    expect(s.anomaly.suspected).toBe(true);
  });
});
