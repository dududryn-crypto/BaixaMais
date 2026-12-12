import { describe, expect, it } from "vitest";
import { dealFormSchema, parseLocalDateTime, toLocalInput, trackSchema } from "@/lib/validation/schemas";

const valid = {
  title: "Fone bluetooth",
  promotionalPrice: "199,90",
  originalPrice: "299,90",
  originalLink: "https://produto.mercadolivre.com.br/MLB-1234567890",
  affiliateLink: "https://mercadolivre.com/sec/abc",
};

describe("validação de formulários", () => {
  it("aceita oferta válida e normaliza preços", () => {
    const r = dealFormSchema.safeParse(valid);
    expect(r.success).toBe(true);
    if (r.success) {
      expect(r.data.promotionalPrice).toBe("199.90");
      expect(r.data.originalPrice).toBe("299.90");
      expect(r.data.featured).toBe(false);
    }
  });
  it("rejeita preço anterior menor que o atual", () => {
    const r = dealFormSchema.safeParse({ ...valid, originalPrice: "100" });
    expect(r.success).toBe(false);
  });
  it("rejeita URL javascript:", () => {
    expect(dealFormSchema.safeParse({ ...valid, originalLink: "javascript:alert(1)" }).success).toBe(false);
    expect(dealFormSchema.safeParse({ ...valid, affiliateLink: "javascript:alert(1)" }).success).toBe(false);
  });
  it("tracking aceita apenas IDs no formato esperado", () => {
    expect(trackSchema.safeParse({ dealId: "clx1234567890abc" }).success).toBe(true);
    expect(trackSchema.safeParse({ dealId: "1; DROP TABLE" }).success).toBe(false);
  });
  it("datas datetime-local são interpretadas no horário de Brasília", () => {
    const d = parseLocalDateTime("2026-11-20T10:00");
    expect(d?.toISOString()).toBe("2026-11-20T13:00:00.000Z");
    expect(toLocalInput(d)).toBe("2026-11-20T10:00");
    expect(parseLocalDateTime("lixo")).toBeNull();
  });
});
