import { describe, expect, it } from "vitest";
import { guardClaims, validateForAutoPublish, validateForPublish, type PublishCheckInput } from "@/services/ai/deal-validator";
import { analyzePriceHistory } from "@/services/ai/price-analyzer";

const ok: PublishCheckInput = {
  title: "Produto válido",
  promotionalPrice: "100",
  originalPrice: "150",
  affiliateLink: "https://mercadolivre.com/sec/abc",
  affiliateLinkValid: true,
  originalLink: "https://produto.mercadolivre.com.br/MLB-1234567890",
  availability: "ACTIVE",
  priceConfirmedAt: new Date(),
};

describe("validação de publicação", () => {
  it("aceita oferta completa", () => {
    expect(validateForPublish(ok).ok).toBe(true);
  });
  it("exige link afiliado válido", () => {
    expect(validateForPublish({ ...ok, affiliateLink: null }).errors.join()).toMatch(/afiliado/);
    expect(validateForPublish({ ...ok, affiliateLinkValid: false }).ok).toBe(false);
  });
  it("demonstração dispensa link afiliado", () => {
    expect(validateForPublish({ ...ok, affiliateLink: null, affiliateLinkValid: false, isDemo: true }).ok).toBe(true);
  });
  it("bloqueia produto esgotado e preço inconsistente", () => {
    expect(validateForPublish({ ...ok, availability: "OUT_OF_STOCK" }).ok).toBe(false);
    expect(validateForPublish({ ...ok, originalPrice: "90" }).ok).toBe(false);
  });
  it("avisa quando o preço não foi confirmado pela fonte", () => {
    expect(validateForPublish({ ...ok, priceConfirmedAt: null }).warnings.length).toBeGreaterThan(0);
  });
  it("publicação automática exige histórico, pontuação e preço recente", () => {
    const rules = { minScore: 80, minDiscount: 15, minHistoryDays: 7, maxPriceAgeMinutes: 60 };
    const r = validateForAutoPublish({ ...ok, score: 90, falseDiscountSuspected: false, stats: analyzePriceHistory([], "100") }, rules);
    expect(r.ok).toBe(false);
    expect(r.errors.join(" ")).toMatch(/Histórico/);
  });
});

describe("filtro de afirmações", () => {
  it("remove 'menor preço da história' sempre", () => {
    const g = guardClaims("Menor preço da história! Aproveite.", null);
    expect(g.text).not.toMatch(/hist[óo]ria/i);
    expect(g.removed).toContain("menor preço da história");
  });
  it("só permite 'menor preço registrado' com dados", () => {
    expect(guardClaims("Menor preço registrado.", null).removed).toContain("menor preço registrado");
    const day = (n: number) => new Date(Date.UTC(2026, 0, 1 + n));
    const stats = analyzePriceHistory([200, 210, 190, 150].map((p, i) => ({ price: String(p), recordedAt: day(i * 4) })), "150");
    expect(guardClaims("Menor preço registrado.", stats).removed).toHaveLength(0);
  });
  it("remove valores em R$ escritos no texto", () => {
    const g = guardClaims("Sai por R$ 99,90 hoje", null);
    expect(g.text).not.toMatch(/R\$/);
  });
});
