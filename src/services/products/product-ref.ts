import type { Platform } from "@prisma/client";
import { amazonAsin, shopeeIds } from "@/services/affiliate/url-tools";
import { parseMercadoLivreUrl } from "@/services/mercadolivre/url";

export interface ProductRef {
  externalId: string;
  idKind: "item" | "catalog_product";
}

/**
 * Código do produto lido do próprio link (MLB..., ASIN, loja.item da Shopee), sem consultar a loja.
 * Serve para reconhecer o mesmo produto em links diferentes.
 */
export function productRefFromUrl(platform: Platform, raw: string): ProductRef | null {
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    return null;
  }
  if (platform === "MERCADO_LIVRE") {
    const r = parseMercadoLivreUrl(raw);
    return r?.externalId ? { externalId: r.externalId, idKind: r.idKind === "catalog_product" ? "catalog_product" : "item" } : null;
  }
  if (platform === "AMAZON") {
    const asin = amazonAsin(url);
    return asin ? { externalId: asin, idKind: "item" } : null;
  }
  if (platform === "SHOPEE") {
    const ids = shopeeIds(url);
    return ids ? { externalId: `${ids.shopId}.${ids.itemId}`, idKind: "item" } : null;
  }
  return null;
}
