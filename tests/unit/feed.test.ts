import { describe, expect, it } from "vitest";
import { filtersToQuery, relativeTime, type FeedFilters } from "@/lib/feed/types";
import { buildFeedWhere, computeBadges, isLowestRecorded, parseFeedParams } from "@/services/products/feed";
import { commentInputSchema, normalizeComment } from "@/services/community/community";
import { dealFormSchema } from "@/lib/validation/schemas";

const base: FeedFilters = { ordem: "destaques", pagina: 1, disponibilidade: "disponiveis" };

describe("parseFeedParams", () => {
  it("lê filtros válidos e ignora inválidos sem quebrar", () => {
    const f = parseFeedParams({ categoria: "eletronicos-audio", loja: "../x", min: "50", max: "1.299,90", desconto: "30", cupom: "1", frete: "0", ordem: "maior-desconto", pagina: "3" });
    expect(f.categoria).toBe("eletronicos-audio");
    expect(f.loja).toBeUndefined();
    expect(f.min).toBe("50.00");
    expect(f.max).toBe("1299.90");
    expect(f.desconto).toBe(30);
    expect(f.cupom).toBe(true);
    expect(f.frete).toBe(false);
    expect(f.ordem).toBe("maior-desconto");
    expect(f.pagina).toBe(3);
  });
  it("usa padrões e rejeita ordem/página fora do esperado", () => {
    const f = parseFeedParams({ ordem: "hack", pagina: "-2", desconto: "120" }, { ordem: "recentes" });
    expect(f.ordem).toBe("recentes");
    expect(f.pagina).toBe(1);
    expect(f.desconto).toBeUndefined();
  });
});

describe("filtersToQuery", () => {
  it("omite valores padrão e vazios", () => {
    expect(filtersToQuery(base)).toBe("");
    expect(filtersToQuery({ ...base, cupom: true, ordem: "recentes", pagina: 2 })).toBe("cupom=1&ordem=recentes&pagina=2");
    expect(filtersToQuery({ ...base, loja: "ml" }, { loja: undefined })).toBe("");
  });
});

describe("buildFeedWhere", () => {
  it("cada filtro vira uma condição real", () => {
    const w = buildFeedWhere({ ...base, categoria: "audio", loja: "ml", tag: "bt", min: "10.00", max: "20.00", desconto: 20, cupom: true, frete: true, q: "fone" });
    const and = w.AND as unknown[];
    // liveDealWhere + disponibilidade + 9 filtros
    expect(and.length).toBe(11);
    expect(JSON.stringify(and)).toContain('"couponCode":{"not":null}');
    expect(JSON.stringify(and)).toContain('"freeShipping":true');
  });
  it("'todas' não restringe disponibilidade além do feed público", () => {
    expect((buildFeedWhere({ ...base, disponibilidade: "todas" }).AND as unknown[]).length).toBe(1);
  });
});

describe("selos", () => {
  const now = Date.now();
  const d = { featured: false, isDemo: false, availability: "ACTIVE", priceConfirmedAt: new Date(now - 3600_000), freeShipping: true, couponCode: "X", publishedAt: new Date(now - 2 * 3600_000) };
  it("só aplica selos com critério real", () => {
    expect(computeBadges(d, false, now)).toEqual(["verificada", "cupom", "frete-gratis", "recente"]);
    expect(computeBadges({ ...d, priceConfirmedAt: new Date(now - 30 * 3600_000), availability: "PRICE_CHANGED", couponCode: null, freeShipping: null, publishedAt: new Date(now - 7 * 3600_000) }, false, now)).toEqual([]);
  });
  it("menor preço exige histórico suficiente", () => {
    expect(isLowestRecorded(9000, { minCents: 9000, count: 3, spanDays: 8 })).toBe(true);
    expect(isLowestRecorded(9000, { minCents: 9000, count: 2, spanDays: 8 })).toBe(false);
    expect(isLowestRecorded(9000, { minCents: 9000, count: 5, spanDays: 3 })).toBe(false);
    expect(isLowestRecorded(9100, { minCents: 9000, count: 5, spanDays: 30 })).toBe(false);
  });
});

describe("comentários", () => {
  it("valida, limpa e detecta links", () => {
    const ok = commentInputSchema.parse({ authorName: " Ana <b> ", body: "Comprei, chegou rápido. veja loja.com.br", website: "" });
    const n = normalizeComment(ok);
    expect(n.authorName).toBe("Ana");
    expect(n.hasLink).toBe(true);
    expect(commentInputSchema.safeParse({ authorName: "A", body: "oi" }).success).toBe(false);
    expect(commentInputSchema.safeParse({ authorName: "Ana", body: "texto ok", website: "spam" }).success).toBe(false);
  });
});

describe("cupom no formulário", () => {
  const baseForm = { title: "Fone bom demais", promotionalPrice: "99,90", originalLink: "https://www.mercadolivre.com.br/p/MLB1" };
  it("normaliza e valida o código", () => {
    expect(dealFormSchema.parse({ ...baseForm, couponCode: "frete10" }).couponCode).toBe("FRETE10");
    expect(dealFormSchema.parse(baseForm).couponCode).toBeNull();
    expect(dealFormSchema.safeParse({ ...baseForm, couponCode: "com espaço" }).success).toBe(false);
  });
});

describe("relativeTime", () => {
  it("formata em português", () => {
    const now = Date.parse("2026-11-20T12:00:00Z");
    expect(relativeTime("2026-11-20T11:55:00Z", now)).toBe("há 5 min");
    expect(relativeTime("2026-11-20T09:00:00Z", now)).toBe("há 3 h");
    expect(relativeTime("2026-11-18T12:00:00Z", now)).toBe("há 2 d");
  });
});
