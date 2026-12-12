/**
 * Tipos e rótulos do feed compartilhados entre servidor e navegador
 * (sem imports de servidor: pode ser usado em Client Components).
 */

export type FeedSort = "destaques" | "recentes" | "em-alta" | "menor-preco" | "maior-desconto";

export const FEED_SORTS: Array<{ value: FeedSort; label: string; hint: string }> = [
  { value: "destaques", label: "Destaques", hint: "Escolhidas pela equipe e mais bem avaliadas" },
  { value: "recentes", label: "Recentes", hint: "Publicadas por último" },
  { value: "em-alta", label: "Em alta", hint: "Mais cliques e curtidas nos últimos dias" },
  { value: "menor-preco", label: "Menor preço", hint: "Do mais barato para o mais caro" },
  { value: "maior-desconto", label: "Maior desconto", hint: "Maior desconto informado pela loja" },
];

export type BadgeKey = "verificada" | "menor-preco" | "cupom" | "frete-gratis" | "recente" | "destaque" | "demonstracao";

/** Critérios reais de cada selo (documentados também no tooltip). */
export const BADGE_INFO: Record<BadgeKey, { label: string; title: string }> = {
  verificada: { label: "Verificada", title: "Preço e estoque conferidos pela equipe nas últimas 24 horas" },
  "menor-preco": { label: "Menor preço", title: "Igual ou abaixo do menor preço que registramos (mín. 3 registros em 7 dias)" },
  cupom: { label: "Cupom", title: "Tem cupom informado pela equipe" },
  "frete-gratis": { label: "Frete grátis", title: "Frete grátis informado pela loja" },
  recente: { label: "Nova", title: "Publicada nas últimas 6 horas" },
  destaque: { label: "Destaque", title: "Escolhida pela equipe" },
  demonstracao: { label: "Demonstração", title: "Conteúdo fictício de demonstração" },
};

export interface FeedDeal {
  id: string;
  slug: string;
  title: string;
  price: string;
  originalPrice: string | null;
  discount: number | null;
  imageUrl: string | null;
  storeName: string;
  storeSlug: string | null;
  categoryName: string | null;
  categorySlug: string | null;
  tags: Array<{ name: string; slug: string }>;
  freeShipping: boolean;
  hasCoupon: boolean;
  publishedAt: string | null;
  likes: number;
  dislikes: number;
  comments: number;
  affiliateLink: string | null;
  availability: string;
  badges: BadgeKey[];
}

export interface FeedPage {
  items: FeedDeal[];
  total: number;
  page: number;
  pageSize: number;
  hasMore: boolean;
}

export interface FeedFilters {
  q?: string;
  categoria?: string;
  loja?: string;
  tag?: string;
  min?: string;
  max?: string;
  desconto?: number;
  cupom?: boolean;
  frete?: boolean;
  /** "todas" inclui ofertas em verificação; padrão: só disponíveis confirmadas */
  disponibilidade?: "disponiveis" | "todas";
  ordem: FeedSort;
  pagina: number;
}

/** Serializa filtros em query string (mesma ordem sempre, sem valores vazios). */
export function filtersToQuery(f: Partial<FeedFilters>, overrides: Partial<Record<keyof FeedFilters, string | number | boolean | undefined>> = {}): string {
  const merged: Record<string, unknown> = { ...f, ...overrides };
  const p = new URLSearchParams();
  for (const k of ["q", "categoria", "loja", "tag", "min", "max", "desconto", "cupom", "frete", "disponibilidade", "ordem", "pagina"] as const) {
    const v = merged[k];
    if (v === undefined || v === null || v === "" || v === false) continue;
    if (k === "ordem" && v === "destaques") continue;
    if (k === "pagina" && Number(v) <= 1) continue;
    if (k === "disponibilidade" && v === "disponiveis") continue;
    p.set(k, v === true ? "1" : String(v));
  }
  return p.toString();
}

export function relativeTime(iso: string | null, now = Date.now()): string {
  if (!iso) return "";
  const diff = Math.max(0, now - new Date(iso).getTime());
  const min = Math.floor(diff / 60000);
  if (min < 1) return "agora";
  if (min < 60) return `há ${min} min`;
  const h = Math.floor(min / 60);
  if (h < 24) return `há ${h} h`;
  const d = Math.floor(h / 24);
  if (d < 30) return `há ${d} d`;
  return new Date(iso).toLocaleDateString("pt-BR", { day: "2-digit", month: "short" });
}

export function formatPrice(v: string | null): string {
  if (v === null) return "";
  const n = Number(v);
  return Number.isFinite(n) ? n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" }) : "";
}
