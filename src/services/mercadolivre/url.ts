import { acceptAffiliateUrl } from "@/services/affiliate/structure";
import type { Platform } from "@prisma/client";

export interface NormalizedProductUrl {
  platform: Platform;
  canonicalUrl: string;
  externalId: string | null;
  idKind: "item" | "catalog_product" | "short_link";
  notes: string[];
}

/**
 * Regras de URL do Mercado Livre (Brasil). Puro e sem rede — totalmente testável.
 *
 * Formatos reconhecidos:
 *  - Anúncio:  https://produto.mercadolivre.com.br/MLB-1234567890-titulo-_JM
 *  - Catálogo: https://www.mercadolivre.com.br/titulo/p/MLB12345678
 *              (com anúncio selecionado: ?pdp_filters=item_id:MLB1234567890 ou ?item_id=MLB1234567890)
 *  - Link curto de afiliado: https://mercadolivre.com/sec/XXXXXX
 */

const ML_HOST_SUFFIXES = ["mercadolivre.com.br", "mercadolibre.com", "mercadolivre.com"];

export function isMercadoLivreHost(hostname: string): boolean {
  const h = hostname.toLowerCase().replace(/\.$/, "");
  return ML_HOST_SUFFIXES.some((s) => h === s || h.endsWith(`.${s}`));
}

/** "MLB-123" | "MLB123" | "mlb123" -> "MLB123" */
export function normalizeMlId(raw: string): string | null {
  const m = /^([A-Z]{3})-?(\d{6,15})$/i.exec(raw.trim());
  return m ? `${m[1]!.toUpperCase()}${m[2]}` : null;
}

export function parseMercadoLivreUrl(input: string, siteId = "MLB"): NormalizedProductUrl | null {
  let url: URL;
  try {
    url = new URL(input.trim());
  } catch {
    return null;
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return null;
  if (!isMercadoLivreHost(url.hostname)) return null;

  const notes: string[] = [];
  const path = decodeURIComponent(url.pathname);

  // Link curto de afiliado (não dá para saber o produto sem seguir o redirecionamento)
  if (/^\/sec\/[A-Za-z0-9]+\/?$/.test(path)) {
    return {
      platform: "MERCADO_LIVRE",
      canonicalUrl: `https://${url.hostname}${url.pathname}`,
      externalId: null,
      idKind: "short_link",
      notes: ["Link curto de afiliado: não identifica o produto."],
    };
  }

  // Anúncio selecionado dentro de uma página de catálogo tem prioridade
  const pdpFilter = url.searchParams.get("pdp_filters") ?? "";
  const itemFromFilter = /item_id[:=]([A-Z]{3}-?\d{6,15})/i.exec(pdpFilter)?.[1];
  const itemFromParam = url.searchParams.get("item_id") ?? url.searchParams.get("wid");
  const selectedItem = normalizeMlId(itemFromFilter ?? itemFromParam ?? "");

  const catalog = /\/p\/([A-Z]{3}\d{6,15})(?:[/?#]|$)/i.exec(path);
  const item = /\/([A-Z]{3})-(\d{6,15})(?:-|$)/i.exec(path);

  let externalId: string | null = null;
  let idKind: NormalizedProductUrl["idKind"] = "item";

  if (selectedItem) {
    externalId = selectedItem;
    idKind = "item";
  } else if (catalog) {
    externalId = normalizeMlId(catalog[1]!);
    idKind = "catalog_product";
  } else if (item) {
    externalId = normalizeMlId(`${item[1]}${item[2]}`);
    idKind = "item";
  }

  if (!externalId) return null;
  if (!externalId.startsWith(siteId)) {
    notes.push(`O identificador ${externalId} não é do site ${siteId} (Brasil).`);
  }

  const canonicalUrl =
    idKind === "catalog_product"
      ? `https://www.mercadolivre.com.br/p/${externalId}`
      : `https://produto.mercadolivre.com.br/${externalId.slice(0, 3)}-${externalId.slice(3)}`;

  return { platform: "MERCADO_LIVRE", canonicalUrl, externalId, idKind, notes };
}

/** Link afiliado do Mercado Livre: aceito como o administrador colou (sem análise de formato). */
export function validateMercadoLivreAffiliateUrl(input: string): {
  valid: boolean;
  normalizedUrl: string | null;
  reason?: string;
  warning?: string;
} {
  return acceptAffiliateUrl(input);
}
