/**
 * Nome da loja mostrado ao visitante, tirado do link do produto (e, se preciso, do link afiliado).
 * Assim uma oferta cadastrada à mão aparece como "Mercado Livre", "Amazon", "Shopee" ou "Magalu"
 * em vez de "Outra loja".
 */
const STORES: Array<{ name: string; slug: string; hosts: string[] }> = [
  { name: "Mercado Livre", slug: "mercado-livre", hosts: ["mercadolivre.com.br", "mercadolivre.com", "mercadolibre.com", "meli.la", "mlstatic.com"] },
  { name: "Amazon", slug: "amazon", hosts: ["amazon.com.br", "amazon.com", "amzn.to", "a.co"] },
  { name: "Shopee", slug: "shopee", hosts: ["shopee.com.br", "shopee.com", "shope.ee", "s.shopee.com.br"] },
  { name: "Magalu", slug: "magalu", hosts: ["magazineluiza.com.br", "magalu.com", "magalu.com.br", "magazinevoce.com.br", "maga.lu"] },
];

/** Lojas principais, na ordem em que aparecem no menu "Lojas" */
export const MAIN_STORES = STORES.map(({ name, slug, hosts }) => ({ name, slug, domain: hosts[0] }));

/** Dados de apresentação das lojas parceiras (página da loja, "Lojas em destaque"). */
export interface StoreProfile {
  name: string;
  slug: string;
  fullName: string;
  domain: string;
  website: string;
  /** Cor da marca (borda da imagem nas ofertas, selos) */
  color: string;
  summary: string;
}

export const STORE_PROFILES: StoreProfile[] = [
  {
    name: "Mercado Livre",
    slug: "mercado-livre",
    fullName: "Mercado Livre",
    domain: "mercadolivre.com.br",
    website: "https://www.mercadolivre.com.br",
    color: "#FFE600",
    summary: "Fundado em 1999 na Argentina, o Mercado Livre é um dos maiores marketplaces da América Latina, com milhares de vendedores, entrega rápida pelo Mercado Envios e pagamento pelo Mercado Pago.",
  },
  {
    name: "Amazon",
    slug: "amazon",
    fullName: "Amazon",
    domain: "amazon.com.br",
    website: "https://www.amazon.com.br",
    color: "#131921",
    summary: "Criada em 1994 nos Estados Unidos e no Brasil desde 2012, a Amazon vende de livros a eletrônicos, com produtos próprios e de parceiros, e frete grátis para assinantes Prime.",
  },
  {
    name: "Shopee",
    slug: "shopee",
    fullName: "Shopee",
    domain: "shopee.com.br",
    website: "https://shopee.com.br",
    color: "#EE4D2D",
    summary: "Marketplace criado em 2015 em Singapura e no Brasil desde 2019, a Shopee é conhecida pelos preços baixos, cupons frequentes e campanhas de frete grátis.",
  },
  {
    name: "Magalu",
    slug: "magalu",
    fullName: "Magazine Luiza",
    domain: "magazineluiza.com.br",
    website: "https://www.magazineluiza.com.br",
    color: "#0086FF",
    summary: "Fundada em 1957 em Franca (SP), a Magazine Luiza é uma das maiores varejistas do Brasil, com lojas físicas em todo o país e um grande marketplace online.",
  },
];

export function storeProfile(nameOrSlug: string | null | undefined): StoreProfile | null {
  if (!nameOrSlug) return null;
  return STORE_PROFILES.find((p) => p.slug === nameOrSlug || p.name === nameOrSlug || p.fullName === nameOrSlug) ?? null;
}

function storeEntry(url: string | null | undefined) {
  if (!url) return null;
  let host: string;
  try {
    host = new URL(url).hostname.toLowerCase();
  } catch {
    return null;
  }
  return STORES.find((s) => s.hosts.some((h) => host === h || host.endsWith(`.${h}`))) ?? null;
}

/** Slug da loja principal (mercado-livre, amazon, shopee, magalu) a partir dos links da oferta */
export function storeSlugFromLinks(...urls: Array<string | null | undefined>): string | null {
  for (const u of urls) {
    const e = storeEntry(u);
    if (e) return e.slug;
  }
  return null;
}

export function storeFromUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  let host: string;
  try {
    host = new URL(url).hostname.toLowerCase();
  } catch {
    return null;
  }
  for (const s of STORES) if (s.hosts.some((h) => host === h || host.endsWith(`.${h}`))) return s.name;
  return null;
}

export function storeDisplayName(d: { originalLink?: string | null; affiliateLink?: string | null; storeName?: string | null; fallback: string }): string {
  return storeFromUrl(d.originalLink) ?? storeFromUrl(d.affiliateLink) ?? (d.storeName && d.storeName !== "Outra loja" ? d.storeName : null) ?? d.fallback;
}
