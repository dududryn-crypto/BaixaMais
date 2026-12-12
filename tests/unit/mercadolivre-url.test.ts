import { describe, expect, it } from "vitest";
import { isMercadoLivreHost, normalizeMlId, parseMercadoLivreUrl, validateMercadoLivreAffiliateUrl } from "@/services/mercadolivre/url";

describe("URLs do Mercado Livre", () => {
  it("valida apenas domínios oficiais", () => {
    expect(isMercadoLivreHost("produto.mercadolivre.com.br")).toBe(true);
    expect(isMercadoLivreHost("www.mercadolivre.com.br")).toBe(true);
    expect(isMercadoLivreHost("mercadolivre.com")).toBe(true);
    expect(isMercadoLivreHost("mercadolivre.com.br.evil.com")).toBe(false);
    expect(isMercadoLivreHost("fakemercadolivre.com.br")).toBe(false);
  });
  it("normaliza IDs", () => {
    expect(normalizeMlId("MLB-1234567890")).toBe("MLB1234567890");
    expect(normalizeMlId("mlb1234567")).toBe("MLB1234567");
    expect(normalizeMlId("123")).toBeNull();
  });
  it("identifica anúncio", () => {
    const r = parseMercadoLivreUrl("https://produto.mercadolivre.com.br/MLB-3456789012-fone-bluetooth-_JM?searchVariation=1#pos=2");
    expect(r?.externalId).toBe("MLB3456789012");
    expect(r?.idKind).toBe("item");
    expect(r?.canonicalUrl).toBe("https://produto.mercadolivre.com.br/MLB-3456789012");
  });
  it("identifica catálogo e item selecionado no catálogo", () => {
    const cat = parseMercadoLivreUrl("https://www.mercadolivre.com.br/notebook-x/p/MLB12345678");
    expect(cat?.externalId).toBe("MLB12345678");
    expect(cat?.idKind).toBe("catalog_product");
    const sel = parseMercadoLivreUrl("https://www.mercadolivre.com.br/notebook-x/p/MLB12345678?pdp_filters=item_id:MLB9876543210");
    expect(sel?.externalId).toBe("MLB9876543210");
    expect(sel?.idKind).toBe("item");
  });
  it("reconhece link curto de afiliado sem inventar produto", () => {
    const r = parseMercadoLivreUrl("https://mercadolivre.com/sec/1aBcD2e");
    expect(r?.idKind).toBe("short_link");
    expect(r?.externalId).toBeNull();
  });
  it("rejeita outros domínios e protocolos", () => {
    expect(parseMercadoLivreUrl("https://amazon.com.br/dp/B0000")).toBeNull();
    expect(parseMercadoLivreUrl("javascript:alert(1)")).toBeNull();
    expect(parseMercadoLivreUrl("não é url")).toBeNull();
  });
  it("valida link afiliado", () => {
    expect(validateMercadoLivreAffiliateUrl("https://mercadolivre.com/sec/1aBcD2e").valid).toBe(true);
    expect(validateMercadoLivreAffiliateUrl("http://mercadolivre.com/sec/1aBcD2e").valid).toBe(true);
    expect(validateMercadoLivreAffiliateUrl("https://bit.ly/abc").valid).toBe(true);
    expect(validateMercadoLivreAffiliateUrl("javascript:alert(1)").valid).toBe(false);
    const noMarker = validateMercadoLivreAffiliateUrl("https://produto.mercadolivre.com.br/MLB-1234567890");
    expect(noMarker.valid).toBe(true);
    expect(noMarker.valid).toBe(true);
  });
});
