import { describe, expect, it } from "vitest";
import { amazonAsin, cleanProductUrl, extractUrls, isShortLink, resolveRedirects, shopeeIds, storeForHost } from "@/services/affiliate/url-tools";
import { productRefFromUrl } from "@/services/products/product-ref";
import { validateAffiliateStructure } from "@/services/affiliate/structure";
import { parseEvolutionPayload, senderAllowed, tokenMatches } from "@/services/whatsapp/evolution";
import { decideCuration, discountVerdict, offerState, priceIncreaseExceeds, qualityScore, type DecisionInput, type QualityInput } from "@/services/curation/rules";

const publicResolver = async () => [{ address: "93.184.216.34" }];

describe("URLs recebidas", () => {
  it("extrai links de texto livre sem pontuação final", () => {
    expect(extractUrls("Olha isso: https://www.amazon.com.br/dp/B0C1234567?ref=x). E https://shope.ee/abc!")).toEqual([
      "https://www.amazon.com.br/dp/B0C1234567?ref=x",
      "https://shope.ee/abc",
    ]);
    expect(extractUrls("sem link aqui")).toEqual([]);
  });
  it("identifica a loja e links curtos", () => {
    expect(storeForHost("produto.mercadolivre.com.br")?.platform).toBe("MERCADO_LIVRE");
    expect(storeForHost("www.amazon.com.br")?.platform).toBe("AMAZON");
    expect(storeForHost("evil-amazon.com.br")).toBeNull();
    expect(storeForHost("loja.exemplo.com.br", [{ platform: "OTHER", domains: ["exemplo.com.br"] }])?.platform).toBe("OTHER");
    expect(isShortLink(new URL("https://amzn.to/3abc"))).toBe(true);
    expect(isShortLink(new URL("https://mercadolivre.com/sec/1a2B3c"))).toBe(true);
    expect(isShortLink(new URL("https://www.mercadolivre.com.br/p/MLB123456"))).toBe(false);
  });
  it("remove rastreamento e afiliado de terceiros, preserva o produto", () => {
    const ml = cleanProductUrl("http://produto.mercadolivre.com.br/MLB-123456789-fone?matt_tool=999&utm_source=zap&pdp_filters=item_id:MLB987654321#x", "MERCADO_LIVRE");
    expect(ml).toBe("https://produto.mercadolivre.com.br/MLB-123456789-fone?pdp_filters=item_id%3AMLB987654321");
    const az = cleanProductUrl("https://www.amazon.com.br/dp/B0C1234567?tag=outro-20&th=1&smid=A1", "AMAZON");
    expect(az).toBe("https://www.amazon.com.br/dp/B0C1234567?smid=A1");
    // parâmetro genérico de outra loja não é removido por engano
    expect(cleanProductUrl("https://loja.com.br/p?type=2&utm_medium=x")).toBe("https://loja.com.br/p?type=2");
  });
  it("identifica produtos da Amazon e da Shopee", () => {
    expect(amazonAsin(new URL("https://www.amazon.com.br/Fone-X/dp/B0C1234567/ref=sr_1"))).toBe("B0C1234567");
    expect(amazonAsin(new URL("https://www.amazon.com.br/gp/product/B0C1234567"))).toBe("B0C1234567");
    expect(shopeeIds(new URL("https://shopee.com.br/Fone-Bluetooth-i.123456.7890123"))).toEqual({ shopId: "123456", itemId: "7890123" });
  });
  it("segue redirecionamentos só por hosts permitidos e públicos", async () => {
    const hops: Record<string, Response> = {
      "https://amzn.to/abc": new Response(null, { status: 301, headers: { location: "https://www.amazon.com.br/dp/B0C1234567?tag=x-20" } }),
      "https://www.amazon.com.br/dp/B0C1234567?tag=x-20": new Response("ok", { status: 200 }),
    };
    const fetchImpl = (async (u: URL | string) => hops[u.toString()] ?? new Response(null, { status: 404 })) as typeof fetch;
    await expect(resolveRedirects("https://amzn.to/abc", { allowed: ["amzn.to", "amazon.com.br"], fetchImpl, resolver: publicResolver })).resolves.toBe("https://www.amazon.com.br/dp/B0C1234567?tag=x-20");
    const evil = (async () => new Response(null, { status: 302, headers: { location: "https://evil.example.com/" } })) as typeof fetch;
    await expect(resolveRedirects("https://amzn.to/abc", { allowed: ["amzn.to", "amazon.com.br"], fetchImpl: evil, resolver: publicResolver })).rejects.toThrow(/Host não permitido/);
    await expect(resolveRedirects("https://amzn.to/abc", { allowed: ["amzn.to"], fetchImpl, resolver: async () => [{ address: "10.0.0.5" }] })).rejects.toThrow(/interno ou privado/);
  });
});

describe("Links manuais", () => {
  it("lê o código do produto do próprio link", () => {
    expect(productRefFromUrl("AMAZON", "https://www.amazon.com.br/Fone/dp/B0C1234567?th=1")).toEqual({ externalId: "B0C1234567", idKind: "item" });
    expect(productRefFromUrl("SHOPEE", "https://shopee.com.br/x-i.1.2")).toEqual({ externalId: "1.2", idKind: "item" });
    expect(productRefFromUrl("MERCADO_LIVRE", "https://www.mercadolivre.com.br/x/p/MLB12345678")).toEqual({ externalId: "MLB12345678", idKind: "catalog_product" });
    expect(productRefFromUrl("MERCADO_LIVRE", "https://mercadolivre.com/sec/1aBcD2e")).toBeNull();
    expect(productRefFromUrl("OTHER", "https://www.magazineluiza.com.br/tv/p/abc/")).toBeNull();
  });
  it("valida a estrutura de links de afiliado por loja", () => {
    expect(validateAffiliateStructure("AMAZON", "https://www.amazon.com.br/dp/B0C1234567?tag=faisca-20").valid).toBe(true);
    expect(validateAffiliateStructure("AMAZON", "https://www.amazon.com.br/dp/B0C1234567").valid).toBe(true);
    expect(validateAffiliateStructure("SHOPEE", "https://s.shopee.com.br/AbCd").valid).toBe(true);
    expect(validateAffiliateStructure("SHOPEE", "https://shopee.com.br/x-i.1.2").valid).toBe(true);
    expect(validateAffiliateStructure("SHOPEE", "nao-e-link").valid).toBe(false);
    expect(validateAffiliateStructure("OTHER", "https://tidd.ly/abc").valid).toBe(true);
  });
});

describe("WhatsApp (Evolution API)", () => {
  const payload = {
    event: "messages.upsert",
    instance: "faisca",
    data: { key: { id: "ABC123", remoteJid: "5511999999999@s.whatsapp.net", fromMe: false }, pushName: "Ana", message: { extendedTextMessage: { text: "Corre! https://www.amazon.com.br/dp/B0C1234567 cupom: FAISCA10" } } },
  };
  it("lê texto e links do evento MESSAGES_UPSERT", () => {
    const r = parseEvolutionPayload(payload);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.messages[0]).toMatchObject({ externalId: "faisca:ABC123", sender: "5511999999999@s.whatsapp.net", isGroup: false, urls: ["https://www.amazon.com.br/dp/B0C1234567"] });
    expect(parseEvolutionPayload({ ...payload, event: "CONNECTION_UPDATE" })).toEqual({ ok: true, messages: [], groups: [] });
    expect(parseEvolutionPayload({ foo: 1 }).ok).toBe(false);
  });
  it("só aceita remetentes autorizados e token correto", () => {
    const m = { sender: "5511999999999@s.whatsapp.net", chat: "5511999999999@s.whatsapp.net", fromMe: false };
    expect(senderAllowed(m, [], true)).toBe(false);
    expect(senderAllowed(m, ["5511999999999"], true)).toBe(true);
    expect(senderAllowed(m, ["+55 11 99999-9999"], true)).toBe(true);
    expect(senderAllowed({ ...m, fromMe: true }, [], false)).toBe(false);
    expect(tokenMatches("abc", "abc")).toBe(true);
    expect(tokenMatches("abd", "abc")).toBe(false);
    expect(tokenMatches(null, "abc")).toBe(false);
  });
});

const W = { link: 8, dataConfidence: 8, priceVerified: 8, availability: 8, discount: 9, history: 7, source: 6, coupon: 2, completeness: 5, uniqueness: 6, media: 3 };
const goodInput: QualityInput = {
  link: "affiliate",
  priceConfidence: "CONFIRMED",
  priceAgeMinutes: 10,
  maxPriceAgeMinutes: 60,
  availability: "ACTIVE",
  discount: "confirmed",
  realDiscountPercent: 25,
  historyPoints: 10,
  historySpanDays: 30,
  sourceChecked: true,
  hasCoupon: false,
  completeness: { title: true, image: true, category: true, description: true },
  duplicateOf: null,
  imageCount: 5,
};

describe("Curadoria", () => {
  it("pontuação determinística com pesos configuráveis", () => {
    expect(qualityScore(goodInput, W).score).toBe(100);
    const weak = qualityScore({ ...goodInput, link: "missing", priceConfidence: null, priceAgeMinutes: null, discount: "unverified", historyPoints: 0, historySpanDays: 0 }, W).score;
    expect(weak).toBeLessThan(55);
    // peso zero tira o fator da conta
    expect(qualityScore({ ...goodInput, link: "missing" }, { ...W, link: 0 }).score).toBe(100);
  });
  it("não confia no preço 'de' sem histórico", () => {
    expect(discountVerdict({ statedDiscount: 40, historySufficient: false, vsMedianPercent: null, falseDiscountSuspected: false }).verdict).toBe("unverified");
    expect(discountVerdict({ statedDiscount: 40, historySufficient: true, vsMedianPercent: -20, falseDiscountSuspected: false }).verdict).toBe("confirmed");
    expect(discountVerdict({ statedDiscount: 40, historySufficient: true, vsMedianPercent: 2, falseDiscountSuspected: false }).verdict).toBe("false");
    expect(discountVerdict({ statedDiscount: null, historySufficient: false, vsMedianPercent: null, falseDiscountSuspected: false }).verdict).toBe("none");
  });

  const base: DecisionInput = {
    score: 90, approveMin: 70, rejectBelow: 30, priceValid: true, availability: "ACTIVE", duplicateOf: null, discount: "confirmed",
    allowUnverifiedDiscount: false, link: "affiliate", linkPolicy: "REVIEW", priceConfidence: "CONFIRMED", ai: { verdict: "approve", flags: [] }, aiRequired: true,
  };
  it("aprova só quando tudo confere", () => {
    expect(decideCuration(base).decision).toBe("APPROVED");
    expect(decideCuration({ ...base, ai: null, aiRequired: false }).decision).toBe("APPROVED");
  });
  it("IA nunca aprova sozinha e pode mandar para revisão", () => {
    expect(decideCuration({ ...base, score: 50 }).decision).toBe("REVIEW");
    expect(decideCuration({ ...base, ai: { verdict: "review", flags: ["insufficient_data"] } }).decision).toBe("REVIEW");
    expect(decideCuration({ ...base, score: 60, ai: { verdict: "reject", flags: ["possibly_fake"] } }).decision).toBe("REJECTED");
    expect(decideCuration({ ...base, ai: { verdict: "approve", flags: ["doubtful_discount"] } }).decision).toBe("REVIEW");
  });
  it("bloqueios objetivos e desconto sem prova", () => {
    expect(decideCuration({ ...base, duplicateOf: "outra" }).decision).toBe("REJECTED");
    expect(decideCuration({ ...base, availability: "OUT_OF_STOCK" }).decision).toBe("REJECTED");
    expect(decideCuration({ ...base, priceValid: false }).decision).toBe("REJECTED");
    const d = decideCuration({ ...base, discount: "unverified" });
    expect(d.decision).toBe("REVIEW");
    expect(d.showDiscount).toBe(false);
    const allowed = decideCuration({ ...base, discount: "unverified", allowUnverifiedDiscount: true });
    expect(allowed.decision).toBe("APPROVED");
    expect(allowed.showDiscount).toBe(false);
    expect(decideCuration({ ...base, link: "missing", linkPolicy: "BLOCK" }).decision).toBe("REJECTED");
    expect(decideCuration({ ...base, link: "missing" }).decision).toBe("REVIEW");
    expect(decideCuration({ ...base, score: 20 }).decision).toBe("REJECTED");
  });
  it("aumento de preço além do limite", () => {
    expect(priceIncreaseExceeds(100, 109, 10)).toBe(false);
    expect(priceIncreaseExceeds(100, 111, 10)).toBe(true);
    expect(priceIncreaseExceeds(100, 80, 10)).toBe(false);
  });
  it("situação exibida no painel", () => {
    expect(offerState({ status: "PUBLISHED", availability: "ACTIVE", curationStatus: "APPROVED" })).toBe("active");
    expect(offerState({ status: "PUBLISHED", availability: "OUT_OF_STOCK", curationStatus: "APPROVED" })).toBe("sold_out");
    expect(offerState({ status: "PUBLISHED", availability: "ACTIVE", curationStatus: "SUSPENDED" })).toBe("suspended");
    expect(offerState({ status: "DRAFT", availability: "ACTIVE", curationStatus: "REVIEW" })).toBe("pending_review");
  });
});
