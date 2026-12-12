import type { Platform } from "@prisma/client";
import { assertSafeUrl, isAllowedHost, UnsafeUrlError, type Resolver } from "@/lib/security/url-safety";

/**
 * Ferramentas de URL para links recebidos de fora (WhatsApp, importação):
 * extração, identificação da loja, resolução segura de links curtos e limpeza
 * de parâmetros de rastreamento. Nada aqui confia no texto recebido.
 */

export interface StoreDef {
  platform: Platform;
  label: string;
  /** Domínios das páginas de produto */
  domains: string[];
  /** Domínios de links curtos que redirecionam para a loja */
  shortDomains: string[];
}

export const KNOWN_STORES: StoreDef[] = [
  { platform: "MERCADO_LIVRE", label: "Mercado Livre", domains: ["mercadolivre.com.br", "mercadolibre.com", "mercadolivre.com"], shortDomains: ["mercadolivre.com", "mercadolivre.com.br", "meli.la"] },
  { platform: "AMAZON", label: "Amazon", domains: ["amazon.com.br", "amazon.com"], shortDomains: ["amzn.to", "a.co", "amzn.eu"] },
  { platform: "SHOPEE", label: "Shopee", domains: ["shopee.com.br"], shortDomains: ["shope.ee", "s.shopee.com.br", "shp.ee"] },
];

const URL_RE = /\bhttps?:\/\/[^\s<>"'`{}|\\^\]]+/gi;

/** Extrai URLs http(s) de um texto livre (máx. 10), sem pontuação final colada. */
export function extractUrls(text: string, max = 10): string[] {
  const found = new Set<string>();
  for (const m of text.matchAll(URL_RE)) {
    const u = m[0].replace(/[),.;:!?»”’]+$/u, "");
    try {
      const parsed = new URL(u);
      if (parsed.protocol === "http:" || parsed.protocol === "https:") found.add(parsed.toString());
    } catch {
      /* ignora */
    }
    if (found.size >= max) break;
  }
  return [...found];
}

export function storeForHost(hostname: string, extra: Array<{ platform: Platform; domains: string[] }> = []): { platform: Platform; label: string; domain: string } | null {
  for (const s of KNOWN_STORES) {
    if (isAllowedHost(hostname, s.domains)) return { platform: s.platform, label: s.label, domain: s.domains.find((d) => isAllowedHost(hostname, [d]))! };
  }
  for (const e of extra) {
    const d = e.domains.find((x) => isAllowedHost(hostname, [x]));
    if (d) return { platform: e.platform, label: d, domain: d };
  }
  return null;
}

/** Link curto que precisa ser seguido para saber o produto. */
export function isShortLink(url: URL): boolean {
  const host = url.hostname.toLowerCase();
  if (isAllowedHost(host, ["amzn.to", "a.co", "amzn.eu", "shope.ee", "s.shopee.com.br", "shp.ee", "meli.la"])) return true;
  // Mercado Livre: mercadolivre.com/sec/xxxx
  if (isAllowedHost(host, ["mercadolivre.com", "mercadolivre.com.br"]) && /^\/sec\/[A-Za-z0-9]+\/?$/.test(url.pathname)) return true;
  return false;
}

/** Parâmetros que só servem para rastrear campanhas — seguros de remover em qualquer loja. */
const GENERIC_TRACKING = /^(utm_[a-z_]+|fbclid|gclid|gbraid|wbraid|dclid|msclkid|yclid|igshid|mc_cid|mc_eid|_hsenc|_hsmi|ref_src)$/i;
/** Específicos de cada loja (inclui parâmetros de afiliado de terceiros, que nunca devem ser repassados). */
const STORE_TRACKING: Partial<Record<Platform, RegExp>> = {
  AMAZON: /^(ref|ref_|pf_rd_[a-z]+|pd_rd_[a-z]+|content-id|linkCode|linkId|camp|creative|creativeASIN|ascsubtag|tag|qid|sr|sprefix|keywords|crid|dib|dib_tag|psc|th)$/i,
  MERCADO_LIVRE: /^(matt_[a-z_]+|tracking_id|searchVariation|position|search_layout|type|deal_print_id|c_id|c_uid|reco_[a-z_]+|polycard_client|sid|source|forceInApp)$/i,
  SHOPEE: /^(sp_atk|xptdk|smtt|uls_trackid|mmp_pid|af_[a-z_]+)$/i,
};
/** Parâmetros que identificam o produto/variação e nunca são removidos. */
const KEEP_PARAMS = /^(item_id|wid|pdp_filters|variation|attributes|sku|itemId|shopId|asin|smid|m)$/i;

export function cleanProductUrl(raw: string, platform?: Platform | null): string {
  const url = new URL(raw);
  url.hash = "";
  const store = platform ? STORE_TRACKING[platform] : undefined;
  for (const key of [...url.searchParams.keys()]) {
    if (KEEP_PARAMS.test(key)) continue;
    if (GENERIC_TRACKING.test(key) || store?.test(key)) url.searchParams.delete(key);
  }
  url.protocol = "https:";
  return url.toString();
}

/** Extrai o ASIN de URLs de produto da Amazon. */
export function amazonAsin(url: URL): string | null {
  const m = /\/(?:dp|gp\/product|gp\/aw\/d|exec\/obidos\/ASIN|o\/ASIN)\/([A-Z0-9]{10})(?:[/?]|$)/i.exec(url.pathname);
  return m ? m[1]!.toUpperCase() : null;
}

/** Identifica o produto da Shopee: /produto-i.SHOP.ITEM ou /product/SHOP/ITEM */
export function shopeeIds(url: URL): { shopId: string; itemId: string } | null {
  const a = /-i\.(\d+)\.(\d+)/.exec(url.pathname);
  if (a) return { shopId: a[1]!, itemId: a[2]! };
  const b = /\/product\/(\d+)\/(\d+)/.exec(url.pathname);
  if (b) return { shopId: b[1]!, itemId: b[2]! };
  return null;
}

export interface ResolveOptions {
  /** Domínios aceitos em qualquer salto (curtos + lojas) */
  allowed: string[];
  maxRedirects?: number;
  timeoutMs?: number;
  resolver?: Resolver;
  fetchImpl?: typeof fetch;
}

/**
 * Segue redirecionamentos de um link curto SEM baixar o conteúdo, validando cada salto
 * (https, host permitido, DNS sem IP privado). Retorna a URL final.
 */
export async function resolveRedirects(raw: string, opts: ResolveOptions): Promise<string> {
  const f = opts.fetchImpl ?? fetch;
  let current = raw;
  for (let hop = 0; hop <= (opts.maxRedirects ?? 5); hop++) {
    const url = await assertSafeUrl(current, opts.allowed, opts.resolver);
    const res = await f(url, {
      method: "GET",
      redirect: "manual",
      signal: AbortSignal.timeout(opts.timeoutMs ?? 8000),
      headers: { Accept: "text/html", "User-Agent": "Mozilla/5.0 (compatible; BaixaMais/1.0; +link-check)" },
    });
    await res.body?.cancel().catch(() => undefined);
    if (res.status >= 300 && res.status < 400) {
      const loc = res.headers.get("location");
      if (!loc) throw new UnsafeUrlError("Redirecionamento sem destino.");
      current = new URL(loc, url).toString();
      continue;
    }
    if (res.status >= 400) throw new Error(`O link respondeu HTTP ${res.status}.`);
    return url.toString();
  }
  throw new UnsafeUrlError("Redirecionamentos demais.");
}

export function allStoreDomains(extra: string[] = []): string[] {
  return [...new Set([...KNOWN_STORES.flatMap((s) => [...s.domains, ...s.shortDomains]), ...extra])];
}
