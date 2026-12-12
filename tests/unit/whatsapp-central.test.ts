import { describe, expect, it } from "vitest";
import {
  checkAiAgainstText,
  cleanMagaluUrl,
  computeValidity,
  dedupeKeyFor,
  likelySameOffer,
  looksLikeOffer,
  prefilterStores,
  readCoupon,
  readPercent,
  readPrices,
  storeFromText,
  storeHintForHost,
  titleFromText,
  type AiExtraction,
} from "@/services/whatsapp/capture-rules";
import { parseEvolutionPayload } from "@/services/whatsapp/evolution";

const msg = `🔥 Fone Bluetooth JBL Tune 520BT Preto
De R$ 349,90 por R$ 199,90
Ou 10x de R$ 19,99
Use o cupom JBL20
https://www.amazon.com.br/dp/B0C1234567`;

describe("Central WhatsApp — leitura do texto", () => {
  it("separa preço, preço anterior e parcelas", () => {
    expect(readPrices(msg)).toMatchObject({ price: "199.90", originalPrice: "349.90" });
    expect(readPrices("Só R$ 1.299,00 no Pix").price).toBe("1299.00");
    expect(readPrices("Notebook R$ 2.499 em 12x de R$ 208,25").price).toBe("2499.00");
    expect(readPrices("sem preço aqui").price).toBeNull();
  });
  it("lê cupom e percentual sem confundir palavras comuns", () => {
    expect(readCoupon(msg)).toBe("JBL20");
    expect(readCoupon("Cupom: BAIXA10 válido hoje")).toBe("BAIXA10");
    expect(readCoupon("aplique o cupom no carrinho")).toBeNull();
    expect(readPercent("43% OFF só hoje")).toBe(43);
  });
  it("filtra conversas que não são ofertas", () => {
    expect(looksLikeOffer({ text: "bom dia pessoal, regras do grupo", urls: [], hasImage: false }).likely).toBe(false);
    expect(looksLikeOffer({ text: msg, urls: ["https://www.amazon.com.br/dp/B0C1234567"], hasImage: false }).likely).toBe(true);
    expect(looksLikeOffer({ text: "Promoção! R$ 99,90", urls: [], hasImage: true }).likely).toBe(true);
  });
  it("extrai um título útil da primeira linha", () => {
    expect(titleFromText(msg)).toBe("Fone Bluetooth JBL Tune 520BT Preto");
  });
});

describe("Central WhatsApp — lojas e duplicidade", () => {
  it("identifica a loja só por domínio ou nome explícito", () => {
    expect(storeHintForHost("www.amazon.com.br")?.label).toBe("Amazon");
    expect(storeHintForHost("s.click.aliexpress.com")?.label).toBe("AliExpress");
    expect(storeHintForHost("www.kabum.com.br")?.label).toBe("KaBuM!");
    expect(storeHintForHost("amazon.com.br.golpe.io")).toBeNull();
    expect(storeFromText("Oferta na Magalu!")?.label).toBe("Magalu");
    expect(storeFromText("Amazon ou Shopee?")).toBeNull();
  });
  it("tira o parceiro do link da Magalu", () => {
    expect(cleanMagaluUrl("https://www.magazinevoce.com.br/magazinefulano/tv-50/p/abc123/et/tv4k/?partner_id=1")).toBe("https://www.magazineluiza.com.br/tv-50/p/abc123/et/tv4k/");
    expect(cleanMagaluUrl("https://www.magazineluiza.com.br/tv-50/p/abc123/et/tv4k/?promoter_id=9&seller_id=x")).toBe("https://www.magazineluiza.com.br/tv-50/p/abc123/et/tv4k/?seller_id=x");
    expect(cleanMagaluUrl("https://www.kabum.com.br/produto/1?partner_id=1")).toBe("https://www.kabum.com.br/produto/1?partner_id=1");
  });
  it("filtra pelas lojas aceitas", () => {
    const four = ["Mercado Livre", "Magalu", "Amazon", "Shopee"];
    const run = (hosts: string[], text = "", canReadImage = false, accepted = four) => prefilterStores({ linkStores: hosts.map(storeHintForHost), text, canReadImage }, accepted).keep;
    for (const h of ["meli.la", "www.mercadolivre.com.br", "www.magazinevoce.com.br", "www.magazineluiza.com.br", "amzn.to", "s.shopee.com.br", "br.shp.ee"]) expect(run([h]), h).toBe(true);
    for (const h of ["www.kabum.com.br", "s.click.aliexpress.com", "www.americanas.com.br"]) expect(run([h], "melhor que na Amazon", true), h).toBe(false);
    expect(run(["www.kabum.com.br", "amzn.to"])).toBe(true);
    expect(run(["grupo.promo.link"], "TV na Amazon R$ 999")).toBe(true);
    expect(run(["grupo.promo.link"], "TV R$ 999")).toBe(false);
    expect(run([], "Promoção R$ 99", true)).toBe(true);
    expect(run(["www.kabum.com.br"], "", false, [])).toBe(true);
  });
  it("gera a mesma chave para o mesmo produto e reconhece títulos parecidos", () => {
    expect(dedupeKeyFor({ platform: "AMAZON", externalId: "B0C1234567" })).toBe("AMAZON:B0C1234567");
    expect(dedupeKeyFor({ normalizedUrl: "https://www.kabum.com.br/produto/123/ssd?x=1" })).toBe("url:kabum.com.br/produto/123/ssd");
    expect(likelySameOffer({ title: "Fone JBL Tune 520BT Preto", price: "199.90" }, { title: "JBL Tune 520BT fone bluetooth preto", price: "199.90" })).toBe(true);
    expect(likelySameOffer({ title: "Air Fryer Mondial 4L", price: "299.00" }, { title: "Smart TV Samsung 50", price: "2299.00" })).toBe(false);
  });
});

describe("Central WhatsApp — a IA não inventa dados", () => {
  const base: AiExtraction = { isOffer: true, title: "Fone JBL", brand: "JBL", model: "520BT", variants: null, storeName: "Amazon", price: 199.9, originalPrice: 349.9, coupon: "JBL20", shipping: null, features: [], validity: "valid", confidence: 90, reasons: [] };
  it("aceita só preços e cupom que estão na mensagem", () => {
    const ok = checkAiAgainstText(base, msg, { hasImage: false });
    expect(ok.price).toBe("199.90");
    expect(ok.coupon).toBe("JBL20");
    const bad = checkAiAgainstText({ ...base, price: 149.9, coupon: "INVENTADO" }, msg, { hasImage: false });
    expect(bad.price).toBeNull();
    expect(bad.coupon).toBeNull();
    expect(bad.notes.length).toBeGreaterThan(0);
  });
  it("loja da IA só vale se estiver citada", () => {
    expect(checkAiAgainstText({ ...base, storeName: "Magalu" }, msg, { hasImage: false }).store).toBeNull();
  });
  it("classifica validade", () => {
    expect(computeValidity({ hasUrl: true, price: "1.00", title: "x", text: "ok" })).toBe("VALID");
    expect(computeValidity({ hasUrl: false, price: "1.00", title: "x", text: "ok" })).toBe("INCOMPLETE");
    expect(computeValidity({ hasUrl: true, price: "1.00", title: "x", text: "ESGOTOU pessoal" })).toBe("EXPIRED");
  });
});

describe("Evolution — grupos e imagens", () => {
  it("lê mensagem de grupo com imagem em base64 e eventos de grupos", () => {
    const r = parseEvolutionPayload({
      event: "messages.upsert",
      instance: "bm",
      data: {
        key: { id: "X1", remoteJid: "120363000000000000@g.us", participant: "5511988887777@s.whatsapp.net" },
        pushName: "Promo Bot",
        messageTimestamp: 1795472000,
        message: { imageMessage: { caption: "Air fryer R$ 299,90 https://s.shopee.com.br/abc", mimetype: "image/jpeg" }, base64: "/9j/4AAQSkZJRg==" },
      },
    });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.messages[0]).toMatchObject({ isGroup: true, chat: "120363000000000000@g.us", urls: ["https://s.shopee.com.br/abc"] });
    expect(r.messages[0]!.image?.thumbnail).toBe(false);
    const g = parseEvolutionPayload({ event: "GROUPS_UPSERT", data: [{ id: "120363000000000000@g.us", subject: "Promoções Tech" }] });
    expect(g.ok && g.groups[0]).toMatchObject({ jid: "120363000000000000@g.us", name: "Promoções Tech" });
  });
});
