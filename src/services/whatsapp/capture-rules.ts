import type { CaptureValidity, Platform } from "@prisma/client";
import { centsToDecimalString, toCents } from "@/lib/utils/money";
import { isAllowedHost } from "@/lib/security/url-safety";
import { KNOWN_STORES } from "@/services/affiliate/url-tools";

/**
 * Regras puras (sem banco, sem rede) da Central de Ofertas WhatsApp:
 * leitura de preços/cupons do texto, filtro de mensagens irrelevantes, identificação de loja
 * pelo domínio, chave de duplicidade, similaridade de títulos e validação da saída da IA
 * contra o texto original (a IA nunca pode "criar" preço, cupom, loja ou link).
 */

export interface StoreHint {
  label: string;
  platform: Platform;
  domains: string[];
  /** Palavras que identificam a loja no texto (só usadas quando não há link) */
  words: RegExp;
}

export const STORE_HINTS: StoreHint[] = [
  ...KNOWN_STORES.map((s) => ({
    label: s.label,
    platform: s.platform,
    domains: [...s.domains, ...s.shortDomains],
    words: s.platform === "AMAZON" ? /\bamazon\b/i : s.platform === "SHOPEE" ? /\bshopee\b/i : /\bmercado\s*livre\b|\bmeli\b/i,
  })),
  { label: "AliExpress", platform: "OTHER", domains: ["aliexpress.com", "aliexpress.us", "s.click.aliexpress.com", "a.aliexpress.com"], words: /\baliexpress\b|\baliexpres\b/i },
  { label: "Magalu", platform: "OTHER", domains: ["magazineluiza.com.br", "magalu.com", "magalu.com.br", "divulgador.magalu.com", "magazinevoce.com.br", "mgl.io"], words: /\bmagalu\b|\bmagazine\s*luiza\b/i },
  { label: "KaBuM!", platform: "OTHER", domains: ["kabum.com.br", "tidd.ly"], words: /\bkabum\b/i },
  { label: "Americanas", platform: "OTHER", domains: ["americanas.com.br"], words: /\bamericanas\b/i },
  { label: "Casas Bahia", platform: "OTHER", domains: ["casasbahia.com.br"], words: /\bcasas\s*bahia\b/i },
  { label: "Ponto", platform: "OTHER", domains: ["pontofrio.com.br", "pontofrio.com"], words: /\bponto\s*frio\b/i },
  { label: "Carrefour", platform: "OTHER", domains: ["carrefour.com.br"], words: /\bcarrefour\b/i },
  { label: "Netshoes", platform: "OTHER", domains: ["netshoes.com.br"], words: /\bnetshoes\b/i },
  { label: "Centauro", platform: "OTHER", domains: ["centauro.com.br"], words: /\bcentauro\b/i },
  { label: "Pichau", platform: "OTHER", domains: ["pichau.com.br"], words: /\bpichau\b/i },
  { label: "Terabyte", platform: "OTHER", domains: ["terabyteshop.com.br"], words: /\bterabyte\b/i },
  { label: "Submarino", platform: "OTHER", domains: ["submarino.com.br"], words: /\bsubmarino\b/i },
];

/** Encurtadores genéricos que podem ser seguidos (cada salto é validado contra SSRF) */
export const GENERIC_SHORTENERS = ["bit.ly", "tinyurl.com", "cutt.ly", "encurtador.com.br", "is.gd", "t.co", "rebrand.ly", "shorturl.at"];

export function storeHintForHost(hostname: string): StoreHint | null {
  return STORE_HINTS.find((s) => isAllowedHost(hostname, s.domains)) ?? null;
}

export function isGenericShortener(url: URL): boolean {
  return isAllowedHost(url.hostname, GENERIC_SHORTENERS);
}

export function allCaptureDomains(): string[] {
  return [...new Set([...STORE_HINTS.flatMap((s) => s.domains), ...GENERIC_SHORTENERS])];
}

/** Loja citada no texto (sem link): só aceita nomes conhecidos, nunca suposição */
export function storeFromText(text: string): StoreHint | null {
  const found = STORE_HINTS.filter((s) => s.words.test(text));
  return found.length === 1 ? found[0]! : null;
}

/**
 * Link de parceiro Magalu → página normal do produto, sem a identificação de quem postou
 * (magazinevoce.com.br/LOJA/produto/p/ID/... → magazineluiza.com.br/produto/p/ID/...).
 * Também faz o mesmo produto postado por parceiros diferentes contar como uma oferta só.
 */
export function cleanMagaluUrl(raw: string): string {
  const url = new URL(raw);
  if (!isAllowedHost(url.hostname, ["magazinevoce.com.br", "magazineluiza.com.br"])) return raw;
  for (const k of ["partner_id", "promoter_id"]) url.searchParams.delete(k);
  const m = isAllowedHost(url.hostname, ["magazinevoce.com.br"]) ? /^\/[^/]+(\/[^/]+\/p\/[^/]+(?:\/.*)?)$/.exec(url.pathname) : null;
  if (m) {
    url.hostname = "www.magazineluiza.com.br";
    url.pathname = m[1]!;
  }
  return url.toString();
}

/** Loja está na lista de lojas aceitas? (lista vazia = aceita todas) */
export function storeAccepted(store: StoreHint | null, accepted: string[]): boolean {
  return !accepted.length || (store !== null && accepted.includes(store.label));
}

/**
 * Filtro de lojas ANTES da IA (não gasta IA com loja que não interessa):
 * - o domínio do link decide sempre que a loja for reconhecida;
 * - link desconhecido ou mensagem sem link só segue se o texto citar uma loja aceita
 *   ou se houver imagem para a IA ler. Depois da IA, a loja é conferida de novo.
 */
export function prefilterStores(input: { linkStores: Array<StoreHint | null>; text: string; canReadImage: boolean }, accepted: string[]): { keep: boolean; reason: string } {
  if (!accepted.length) return { keep: true, reason: "todas as lojas aceitas" };
  const known = input.linkStores.filter((s): s is StoreHint => s !== null);
  if (known.some((s) => storeAccepted(s, accepted))) return { keep: true, reason: "link de loja aceita" };
  if (known.length) return { keep: false, reason: `loja fora da lista (${[...new Set(known.map((s) => s.label))].join(", ")})` };
  if (STORE_HINTS.some((s) => storeAccepted(s, accepted) && s.words.test(input.text))) return { keep: true, reason: "texto cita loja aceita" };
  if (input.canReadImage) return { keep: true, reason: "imagem para a IA identificar a loja" };
  return { keep: false, reason: "nenhuma loja aceita no link ou no texto" };
}

// ---------------------------------------------------------------------------
// Preços, cupons e percentuais
// ---------------------------------------------------------------------------

const MONEY_RE = /R\$\s*~?\s*(\d{1,3}(?:\.\d{3})+(?:,\d{1,2})?|\d+(?:,\d{1,2})?|\d+\.\d{2})/gi;

export interface PriceFinding {
  /** valor em centavos */
  cents: number;
  /** índice no texto */
  at: number;
  /** parcela ("12x de R$ 10") — não é o preço do produto */
  installment: boolean;
  /** precedido de "de"/"era"/"antes" ou riscado (~R$ 199~) */
  before: boolean;
  /** precedido de "por"/"apenas"/"só"/"agora" */
  after: boolean;
}

function moneyToCents(raw: string): number | null {
  const v = /,\d{1,2}$/.test(raw) ? raw.replace(/\./g, "").replace(",", ".") : raw.replace(/\.(?=\d{3}(?:\D|$))/g, "");
  return toCents(v);
}

export function findPrices(text: string): PriceFinding[] {
  const out: PriceFinding[] = [];
  for (const m of text.matchAll(MONEY_RE)) {
    const cents = moneyToCents(m[1]!);
    if (!cents || cents <= 0 || cents > 100_000_000) continue;
    const at = m.index ?? 0;
    const prefix = text.slice(Math.max(0, at - 24), at).toLowerCase();
    out.push({
      cents,
      at,
      installment: /\d{1,2}\s*x\s*(de\s*)?$/.test(prefix.trimEnd()) || /\bparcelas?\b[^\n]{0,10}$/.test(prefix),
      before: /\b(de|era|antes|apartir de|a partir de)\s*:?\s*$/.test(prefix.trimEnd()) || /~\s*$/.test(prefix) || /❌\s*$/.test(prefix),
      after: /\b(por|apenas|só|so|agora|sai por|saindo por|pague)\s*:?\s*$/.test(prefix.trimEnd()) || /(✅|🔥|💥|➡️?|👉)\s*$/.test(prefix),
    });
  }
  return out;
}

/** Preço atual e anterior conforme o texto (null quando não dá para saber sem chutar) */
export function readPrices(text: string): { price: string | null; originalPrice: string | null; all: number[] } {
  const found = findPrices(text).filter((p) => !p.installment);
  const all = found.map((f) => f.cents);
  if (!found.length) return { price: null, originalPrice: null, all };
  const marked = found.find((f) => f.after);
  const before = found.find((f) => f.before);
  let price: number | null = marked?.cents ?? null;
  let original: number | null = before?.cents ?? null;
  if (price === null) {
    const distinct = [...new Set(all)];
    if (distinct.length === 1) price = distinct[0]!;
    else if (distinct.length === 2 && before) price = distinct.find((c) => c !== before.cents) ?? null;
    else if (distinct.length === 2) {
      // "R$ 199,90 R$ 99,90": o maior é o anterior só se aparecer primeiro
      const [a, b] = found;
      if (a && b && a.cents > b.cents) {
        price = b.cents;
        original = a.cents;
      }
    }
  }
  if (original !== null && price !== null && original <= price) original = null;
  return { price: price === null ? null : centsToDecimalString(price), originalPrice: original === null ? null : centsToDecimalString(original), all };
}

const COUPON_RES = [
  /\bcupo[mn]\s*(?:de\s*desconto)?\s*[:\-–=]?\s*[*_`"']*([A-Z0-9][A-Z0-9_-]{3,24})/i,
  /\b(?:use|usar|aplique|código|codigo)\s*(?:o\s*)?(?:código|codigo|cupom)?\s*[:\-–]?\s*[*_`"']*([A-Z0-9][A-Z0-9_-]{3,24})/i,
  // "Senha" = cupom em muitos grupos de achadinhos (ex.: "Senha: BLACK20")
  /\bsenha\s*(?:do\s*cupom)?\s*[:\-–=]?\s*[*_`"']*([A-Z0-9][A-Z0-9_-]{3,24})/i,
];
const NOT_COUPON = /^(DE|POR|NO|NA|APP|SITE|LINK|AQUI|ABAIXO|OFF|DESCONTO|VALIDO|VÁLIDO|PRIMEIRA|COMPRA|HOJE|CUPOM|CUPON|CODIGO|CÓDIGO|CARRINHO|PAGAMENTO)$/i;

/** Cupom citado na mensagem. Exige o código escrito em maiúsculas/números, como as lojas publicam. */
export function readCoupon(text: string): string | null {
  for (const re of COUPON_RES) {
    const m = re.exec(text);
    const raw = m?.[1];
    if (!raw || raw !== raw.toUpperCase()) continue;
    if (!NOT_COUPON.test(raw) && /[A-Z]/.test(raw)) return raw;
  }
  return null;
}

export function readPercent(text: string): number | null {
  const m = /(\d{1,2})\s*%\s*(?:off|de\s*desconto|desc)/i.exec(text) ?? /(?:-|desconto\s*de\s*)(\d{1,2})\s*%/i.exec(text);
  const n = m ? Number(m[1]) : NaN;
  return Number.isFinite(n) && n > 0 && n < 95 ? n : null;
}

export const EXPIRED_RE = /\b(esgotou|esgotado|acabou|encerrad[ao]|expirou|expirad[ao]|não\s*está\s*mais|nao\s*esta\s*mais|voltou ao preço)\b/i;
const OFFER_WORDS = /\b(oferta|promo(ção|cao)?|desconto|cupom|senha|achadinho|off|baixou|preço|preco|frete\s*gr[aá]tis|imperd[ií]vel|bug|corre)\b/i;

/** Filtro barato antes da IA: descarta conversas sem nenhum sinal de oferta */
export function looksLikeOffer(input: { text: string; urls: string[]; hasImage: boolean }): { likely: boolean; reason: string } {
  const prices = readPrices(input.text);
  const coupon = readCoupon(input.text);
  if (input.urls.length) return { likely: true, reason: "contém link" };
  if (prices.price && (OFFER_WORDS.test(input.text) || input.hasImage)) return { likely: true, reason: "preço com contexto de oferta" };
  if (coupon && OFFER_WORDS.test(input.text)) return { likely: true, reason: "cupom citado" };
  if (input.hasImage && OFFER_WORDS.test(input.text)) return { likely: true, reason: "imagem com texto de oferta" };
  return { likely: false, reason: "sem link, preço ou cupom" };
}

// ---------------------------------------------------------------------------
// Duplicidade e similaridade
// ---------------------------------------------------------------------------

const STOP = new Set(["de", "da", "do", "das", "dos", "e", "com", "para", "pra", "a", "o", "as", "os", "em", "no", "na", "por", "kit", "un", "unidade", "novo", "original", "oferta", "promo", "promocao"]);

export function titleTokens(title: string): string[] {
  return title
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9 ]+/g, " ")
    .split(/\s+/)
    .filter((t) => t.length > 1 && !STOP.has(t));
}

export function normalizedTitle(title: string): string {
  return [...new Set(titleTokens(title))].sort().join(" ").slice(0, 160);
}

/** Similaridade de Jaccard entre títulos (0–1) */
export function titleSimilarity(a: string, b: string): number {
  const A = new Set(titleTokens(a));
  const B = new Set(titleTokens(b));
  if (!A.size || !B.size) return 0;
  let inter = 0;
  for (const t of A) if (B.has(t)) inter++;
  return inter / (A.size + B.size - inter);
}

export function dedupeKeyFor(c: { platform?: Platform | null; externalId?: string | null; normalizedUrl?: string | null; title?: string | null; price?: string | null }): string | null {
  if (c.platform && c.platform !== "OTHER" && c.externalId) return `${c.platform}:${c.externalId}`;
  if (c.normalizedUrl) {
    try {
      const u = new URL(c.normalizedUrl);
      return `url:${u.hostname.replace(/^www\./, "")}${u.pathname.replace(/\/+$/, "")}`.slice(0, 300);
    } catch {
      /* segue */
    }
  }
  if (c.title) return `t:${normalizedTitle(c.title)}|${toCents(c.price) ?? ""}`;
  return null;
}

/** Mesmo produto provável: título muito parecido e preço até 5% diferente */
export function likelySameOffer(a: { title: string | null; price: string | null }, b: { title: string | null; price: string | null }): boolean {
  if (!a.title || !b.title) return false;
  const sim = titleSimilarity(a.title, b.title);
  const pa = toCents(a.price);
  const pb = toCents(b.price);
  const priceClose = pa && pb ? Math.abs(pa - pb) / Math.max(pa, pb) <= 0.05 : false;
  return sim >= 0.8 || (sim >= 0.6 && priceClose);
}

// ---------------------------------------------------------------------------
// Validação da IA contra o texto
// ---------------------------------------------------------------------------

export interface AiExtraction {
  isOffer: boolean;
  title: string | null;
  brand: string | null;
  model: string | null;
  variants: string | null;
  storeName: string | null;
  /** Categoria/subcategoria (slugs da lista enviada à IA) */
  categorySlug?: string | null;
  subcategorySlug?: string | null;
  price: number | null;
  originalPrice: number | null;
  coupon: string | null;
  shipping: string | null;
  features: string[];
  validity: "valid" | "doubtful" | "incomplete" | "expired";
  confidence: number;
  reasons: string[];
}

/**
 * Aceita da IA só o que pode ser conferido: preços que aparecem no texto, cupom escrito na
 * mensagem, loja conhecida e citada. O que vier de imagem (OCR) é aceito como "aproximado",
 * marcado nos motivos, e nunca substitui um valor lido do texto.
 */
export function checkAiAgainstText(ai: AiExtraction, text: string, opts: { hasImage: boolean }) {
  const notes: string[] = [];
  const textPrices = new Set(readPrices(text).all);
  const ok = (v: number | null) => {
    if (v === null || !Number.isFinite(v) || v <= 0) return null;
    const cents = Math.round(v * 100);
    if (textPrices.has(cents)) return centsToDecimalString(cents);
    if (opts.hasImage) {
      notes.push(`Valor R$ ${(cents / 100).toFixed(2).replace(".", ",")} lido da imagem (confira).`);
      return centsToDecimalString(cents);
    }
    notes.push("A IA sugeriu um preço que não aparece na mensagem; descartado.");
    return null;
  };
  const price = ok(ai.price);
  let originalPrice = ok(ai.originalPrice);
  if (originalPrice && price && (toCents(originalPrice) ?? 0) <= (toCents(price) ?? 0)) originalPrice = null;
  let coupon = ai.coupon?.trim().toUpperCase() ?? null;
  if (coupon && !text.toUpperCase().includes(coupon) && !opts.hasImage) {
    notes.push("Cupom sugerido pela IA não aparece na mensagem; descartado.");
    coupon = null;
  }
  let store: StoreHint | null = null;
  if (ai.storeName) {
    const byName = STORE_HINTS.find((s) => s.words.test(ai.storeName!) || s.label.toLowerCase() === ai.storeName!.toLowerCase());
    if (byName && (byName.words.test(text) || opts.hasImage)) store = byName;
  }
  return { price, originalPrice, coupon, store, notes };
}

export function computeValidity(c: { hasUrl: boolean; price: string | null; title: string | null; aiValidity?: AiExtraction["validity"] | null; text: string }): CaptureValidity {
  if (EXPIRED_RE.test(c.text) || c.aiValidity === "expired") return "EXPIRED";
  if (!c.hasUrl || !c.price || !c.title) return "INCOMPLETE";
  if (c.aiValidity === "doubtful") return "DOUBTFUL";
  return "VALID";
}

export function rulesConfidence(c: { storeKnown: boolean; hasUrl: boolean; price: string | null; title: string | null; coupon: string | null }): number {
  let n = 0;
  if (c.hasUrl) n += 20;
  if (c.storeKnown) n += 20;
  if (c.price) n += 30;
  if (c.title) n += 20;
  if (c.coupon) n += 10;
  return Math.min(100, n);
}

/** Frases de propaganda que aparecem antes/depois do nome do produto nos grupos */
const HYPE_RE =
  /\b(vicio[uo]|viciante|queridinh[oa]|bugou|bug|corre+|correee+|imperd[ií]vel|achad[oa]|achadinh[oa]s?|baixou|despencou|caiu|olha|olhem|gente|socorro|surreal|absurdo|insano|rel[aâ]mpago|s[oó] hoje|aproveit[ae]|garant[ae]|estoque|esgota|últimas|ultimas|menor pre[cç]o|pre[cç]o|por apenas|apenas|frete|parcel|sem juros|\d+x\b|cupom|cupon|senha|link|compre|comprar|clique|clica|resgat[ae]|ative|ativar|aplique|oferta|ofertas|promo[cç][aã]o|promo|desconto|off\b|vale muito|vale a pena|pre[cç]ão|precinho|tá barato|ta barato|barat[oa]|amei|amo|melhor|perfeit[oa]|lindo|linda|top\b|grupo|entre no|segue|siga)\b/i;
const UNIT_RE = /\b\d+(?:[.,]\d+)?\s?(kg|g|mg|ml|l|litros?|gb|tb|mah|w|v|cm|mm|m|pol|polegadas|"|un|unidades|pcs|pe[cç]as|caps|c[aá]psulas|doses|lavagens|metros)\b|\b\d+\s?em\s?1\b|\bkit\s+(com\s+)?\d+/i;

function cleanLine(raw: string): string {
  return raw
    .replace(/https?:\/\/\S+/g, "")
    .replace(/\b(de|por|apenas|só|so)?\s*R\$\s*\d[\d.,]*/gi, "")
    .replace(MONEY_RE, "")
    .replace(/[\p{Extended_Pictographic}\u{FE0F}\u{200D}]/gu, " ")
    .replace(/[*_~`]/g, "")
    .replace(/^[\s\-–—:•|>»▶️✅]+/u, "")
    .replace(/\s+/g, " ")
    .trim();
}

/** Nota de "cara de nome de produto" de uma linha */
function productScore(line: string): number {
  if (line.length < 6 || !/[a-zà-ú]{3}/i.test(line)) return -100;
  const letters = line.replace(/[^a-zà-úA-ZÀ-Ú]/g, "");
  const upper = letters.replace(/[^A-ZÀ-Ú]/g, "").length / Math.max(1, letters.length);
  const wordsN = line.split(" ").length;
  let n = 0;
  if (UNIT_RE.test(line)) n += 30; // 1kg, 128GB, 500ml, 2 em 1...
  if (/\b[A-Z][a-zà-ú]+\b.*\b[A-Z0-9][\w-]*\d|\d[\w-]*[A-Z]/.test(line)) n += 15; // marca + modelo
  if (wordsN >= 3 && wordsN <= 18) n += 15;
  if (line.length >= 15 && line.length <= 120) n += 10;
  if (upper > 0.8 && letters.length > 6) n -= 25; // linha toda em maiúsculas = chamada
  if (/!/.test(line)) n -= 15;
  if (/\?/.test(line)) n -= 20;
  const hype = line.match(new RegExp(HYPE_RE.source, "gi"))?.length ?? 0;
  n -= hype * 20;
  if (/^(o|a|os|as|esse|essa|este|esta|olha|gente|quem)\b/i.test(line)) n -= 10;
  return n;
}

/** Tira chamadas grudadas no nome ("Whey Growth 1kg - CORRE QUE ACABA") */
function trimHype(line: string): string {
  let t = line;
  // pedaço antes do "!" quando o resto parece produto
  const parts = t.split(/!+\s*/).map((x) => x.trim()).filter(Boolean);
  if (parts.length > 1) t = parts.reduce((a, b) => (productScore(b) > productScore(a) ? b : a));
  // corta sufixos separados por " - " / " | " que são propaganda
  const segs = t.split(/\s+[-–—|]\s+/);
  if (segs.length > 1) t = segs.filter((sg, k) => k === 0 || !HYPE_RE.test(sg)).join(" - ");
  return t.replace(/[!.:,;\-–\s]+$/, "").replace(/^[!.:,;\-–\s]+/, "").trim();
}

/** Título sem IA: a linha da mensagem com mais cara de nome de produto (não a primeira linha) */
export function titleFromText(text: string): string | null {
  const lines = text.split(/\r?\n/).map(cleanLine).filter(Boolean);
  let best: { line: string; score: number } | null = null;
  lines.forEach((l, k) => {
    const t = trimHype(l);
    let sc = productScore(t);
    // o nome costuma vir logo antes da linha de preço
    const next = text.split(/\r?\n/).filter((r) => cleanLine(r))[k + 1] ?? "";
    if (/R\$\s*\d/.test(next)) sc += 10;
    if (!best || sc > best.score) best = { line: t, score: sc };
  });
  const b = best as { line: string; score: number } | null;
  if (!b || b.score < 0) return null;
  // Se ficou tudo em maiúsculas, deixa legível ("FONE JBL TUNE" -> "Fone Jbl Tune")
  let out = b.line;
  const letters = out.replace(/[^a-zA-ZÀ-ú]/g, "");
  if (letters && letters === letters.toUpperCase()) out = out
      .split(" ")
      .map((w) => (/\d/.test(w) || w.length <= 3 && /^(JBL|LG|TV|USB|LED|RAM|SSD|HD|PS5|PS4|AOC|HP)$/.test(w) ? w : w.charAt(0) + w.slice(1).toLowerCase()))
      .join(" ");
  return out.slice(0, 160);
}
