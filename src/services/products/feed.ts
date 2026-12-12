import { Prisma } from "@prisma/client";
import { MAIN_STORES, storeDisplayName } from "@/lib/store-name";
import { z } from "zod";
import { prisma } from "@/lib/db/prisma";
import { parseMoneyInput, toCents } from "@/lib/utils/money";
import { sanitizeText } from "@/lib/security/sanitize";
import { PLATFORM_LABEL } from "@/services/integrations/registry";
import { liveDealWhere } from "./deals";
import type { BadgeKey, FeedDeal, FeedFilters, FeedPage, FeedSort } from "@/lib/feed/types";

export const FEED_PAGE_SIZE = 24;
const SORTS: FeedSort[] = ["destaques", "recentes", "em-alta", "menor-preco", "maior-desconto"];
const slug = z.string().trim().max(80).regex(/^[a-z0-9-]+$/);

/** Lê filtros da URL de forma tolerante: valor inválido é ignorado, nunca quebra a página. */
export function parseFeedParams(sp: Record<string, string | string[] | undefined>, defaults: Partial<FeedFilters> = {}): FeedFilters {
  const one = (k: string) => {
    const v = sp[k];
    return Array.isArray(v) ? v[0] : v;
  };
  const okSlug = (v: string | undefined) => (v && slug.safeParse(v).success ? v : undefined);
  const money = (v: string | undefined) => (v ? parseMoneyInput(v) ?? undefined : undefined);
  const disc = Number(one("desconto"));
  const page = Number(one("pagina"));
  const ordem = one("ordem");
  const q = sanitizeText(one("q") ?? "", 100);
  return {
    q: q || defaults.q,
    categoria: okSlug(one("categoria")) ?? defaults.categoria,
    loja: okSlug(one("loja")) ?? defaults.loja,
    tag: okSlug(one("tag")) ?? defaults.tag,
    min: money(one("min")),
    max: money(one("max")),
    desconto: Number.isInteger(disc) && disc > 0 && disc <= 95 ? disc : undefined,
    cupom: one("cupom") === "1" || Boolean(defaults.cupom),
    frete: one("frete") === "1" || Boolean(defaults.frete),
    disponibilidade: one("disponibilidade") === "todas" ? "todas" : "disponiveis",
    ordem: SORTS.includes(ordem as FeedSort) ? (ordem as FeedSort) : (defaults.ordem ?? "destaques"),
    pagina: Number.isInteger(page) && page >= 1 && page <= 200 ? page : 1,
  };
}

export function buildFeedWhere(f: FeedFilters, now = new Date()): Prisma.DealWhereInput {
  const and: Prisma.DealWhereInput[] = [liveDealWhere(now)];
  if (f.disponibilidade !== "todas") and.push({ availability: { in: ["ACTIVE", "PRICE_CHANGED"] } });
  if (f.categoria) {
    and.push({
      OR: [
        { product: { category: { slug: f.categoria, active: true } } },
        { product: { subcategory: { slug: f.categoria, active: true } } },
        // Categoria principal também mostra as ofertas cadastradas só na subcategoria dela
        { product: { subcategory: { active: true, parent: { slug: f.categoria, active: true } } } },
      ],
    });
  }
  if (f.loja) and.push({ store: { slug: f.loja } });
  if (f.tag) and.push({ tags: { some: { tag: { slug: f.tag } } } });
  if (f.min) and.push({ promotionalPrice: { gte: new Prisma.Decimal(f.min) } });
  if (f.max) and.push({ promotionalPrice: { lte: new Prisma.Decimal(f.max) } });
  if (f.desconto) and.push({ discountPercentage: { gte: f.desconto } });
  if (f.cupom) and.push({ couponCode: { not: null } });
  if (f.frete) and.push({ freeShipping: true });
  if (f.q) {
    const q = f.q;
    and.push({
      OR: [
        { title: { contains: q, mode: "insensitive" } },
        { product: { title: { contains: q, mode: "insensitive" } } },
        { tags: { some: { tag: { name: { contains: q, mode: "insensitive" } } } } },
        { store: { name: { contains: q, mode: "insensitive" } } },
      ],
    });
  }
  return { AND: and };
}

/**
 * Ordenações (todas com dados reais):
 * - destaques: escolhidas pela equipe primeiro, depois saldo de curtidas, pontuação do Radar e data;
 * - em-alta: publicadas nos últimos 7 dias, por cliques + curtidas;
 * - menor-preco / maior-desconto / recentes: diretas.
 */
function orderFor(sort: FeedSort): Prisma.DealOrderByWithRelationInput[] {
  switch (sort) {
    case "recentes":
      return [{ publishedAt: "desc" }];
    case "em-alta":
      return [{ clickCount: "desc" }, { likeCount: "desc" }, { commentCount: "desc" }, { publishedAt: "desc" }];
    case "menor-preco":
      return [{ promotionalPrice: "asc" }, { publishedAt: "desc" }];
    case "maior-desconto":
      return [{ discountPercentage: { sort: "desc", nulls: "last" } }, { publishedAt: "desc" }];
    default:
      return [{ featured: "desc" }, { likeCount: "desc" }, { score: { sort: "desc", nulls: "last" } }, { publishedAt: "desc" }];
  }
}

const feedSelect = {
  id: true,
  slug: true,
  title: true,
  promotionalPrice: true,
  originalPrice: true,
  discountPercentage: true,
  affiliateLink: true,
  originalLink: true,
  originalLinkAllowed: true,
  showDiscount: true,
  featured: true,
  isDemo: true,
  availability: true,
  publishedAt: true,
  priceConfirmedAt: true,
  freeShipping: true,
  couponCode: true,
  likeCount: true,
  dislikeCount: true,
  commentCount: true,
  productId: true,
  product: { select: { imageUrl: true, platform: true, category: { select: { name: true, slug: true } }, subcategory: { select: { name: true, slug: true } } } },
  store: { select: { name: true, slug: true } },
  tags: { select: { tag: { select: { name: true, slug: true } } }, take: 4 },
} satisfies Prisma.DealSelect;
type FeedRow = Prisma.DealGetPayload<{ select: typeof feedSelect }>;

/** Menor preço comprovado: >= 3 registros em >= 7 dias e preço atual <= mínimo registrado. */
export function isLowestRecorded(currentCents: number | null, stat: { minCents: number | null; count: number; spanDays: number } | undefined): boolean {
  if (!stat || currentCents === null || stat.minCents === null) return false;
  return stat.count >= 3 && stat.spanDays >= 7 && currentCents <= stat.minCents;
}

export function computeBadges(
  d: { featured: boolean; isDemo: boolean; availability: string; priceConfirmedAt: Date | null; freeShipping: boolean | null; couponCode: string | null; publishedAt: Date | null },
  lowest: boolean,
  now = Date.now(),
): BadgeKey[] {
  const b: BadgeKey[] = [];
  if (d.isDemo) b.push("demonstracao");
  if (d.featured) b.push("destaque");
  if (lowest) b.push("menor-preco");
  if (d.availability === "ACTIVE" && d.priceConfirmedAt && now - d.priceConfirmedAt.getTime() < 24 * 3600_000) b.push("verificada");
  if (d.couponCode) b.push("cupom");
  if (d.freeShipping) b.push("frete-gratis");
  if (d.publishedAt && now - d.publishedAt.getTime() < 6 * 3600_000) b.push("recente");
  return b;
}

type PriceStat = { minCents: number | null; count: number; spanDays: number };
async function priceStats(productIds: string[]): Promise<Map<string, PriceStat>> {
  if (productIds.length === 0) return new Map();
  const rows = await prisma.priceHistory.groupBy({
    by: ["productId"],
    where: { productId: { in: productIds }, recordedAt: { gte: new Date(Date.now() - 180 * 86_400_000) } },
    _min: { price: true, recordedAt: true },
    _max: { recordedAt: true },
    _count: { _all: true },
  });
  return new Map(
    rows.map((r) => [
      r.productId,
      {
        minCents: toCents(r._min.price?.toString() ?? null),
        count: r._count._all,
        spanDays: r._min.recordedAt && r._max.recordedAt ? (r._max.recordedAt.getTime() - r._min.recordedAt.getTime()) / 86_400_000 : 0,
      },
    ]),
  );
}

export async function toFeedDeals(rows: FeedRow[]): Promise<FeedDeal[]> {
  const stats = await priceStats([...new Set(rows.map((r) => r.productId))]);
  const now = Date.now();
  return rows.map((d) => {
    const lowest = isLowestRecorded(toCents(d.promotionalPrice.toString()), stats.get(d.productId));
    const cat = d.product.subcategory ?? d.product.category;
    return {
      id: d.id,
      slug: d.slug,
      title: d.title,
      price: d.promotionalPrice.toString(),
      originalPrice: d.showDiscount ? d.originalPrice?.toString() ?? null : null,
      discount: d.showDiscount && d.discountPercentage ? Math.round(Number(d.discountPercentage)) : null,
      imageUrl: d.product.imageUrl,
      storeName: storeDisplayName({ originalLink: d.originalLink, affiliateLink: d.affiliateLink, storeName: d.store?.name, fallback: PLATFORM_LABEL[d.product.platform] }),
      storeSlug: d.store?.slug ?? null,
      categoryName: cat?.name ?? null,
      categorySlug: cat?.slug ?? null,
      tags: d.tags.map((t) => t.tag),
      freeShipping: Boolean(d.freeShipping),
      hasCoupon: Boolean(d.couponCode),
      publishedAt: d.publishedAt?.toISOString() ?? null,
      likes: d.likeCount,
      dislikes: d.dislikeCount,
      comments: d.commentCount,
      affiliateLink: d.isDemo ? null : d.affiliateLink ?? (d.originalLinkAllowed ? d.originalLink : null),
      availability: d.availability,
      badges: computeBadges(d, lowest, now),
    };
  });
}

export async function getFeed(f: FeedFilters, pageSize = FEED_PAGE_SIZE): Promise<FeedPage> {
  const where = buildFeedWhere(f);
  if (f.ordem === "em-alta") (where.AND as Prisma.DealWhereInput[]).push({ publishedAt: { gte: new Date(Date.now() - 7 * 86_400_000) } });
  const [rows, total] = await prisma.$transaction([
    prisma.deal.findMany({ where, select: feedSelect, orderBy: orderFor(f.ordem), take: pageSize, skip: (f.pagina - 1) * pageSize }),
    prisma.deal.count({ where }),
  ]);
  return { items: await toFeedDeals(rows), total, page: f.pagina, pageSize, hasMore: f.pagina * pageSize < total };
}

export async function getFeedDealsByIds(where: Prisma.DealWhereInput, take: number, orderBy: Prisma.DealOrderByWithRelationInput[] = [{ publishedAt: "desc" }]) {
  const rows = await prisma.deal.findMany({ where: { AND: [liveDealWhere(), where] }, select: feedSelect, orderBy, take });
  return toFeedDeals(rows);
}

// ---------------------------------------------------------------------------
// Facetas (contagens reais de ofertas no ar) para filtros e descoberta
// ---------------------------------------------------------------------------

const LIVE_SQL = Prisma.sql`d."status" IN ('PUBLISHED','SCHEDULED') AND d."publishedAt" <= NOW()
  AND d."availability" IN ('ACTIVE','PRICE_CHANGED','CHECK_PENDING')
  AND (d."expiresAt" IS NULL OR d."expiresAt" > NOW())
  AND d."curationStatus" NOT IN ('REJECTED','SUSPENDED')`;

export interface FacetCategory {
  id: string;
  name: string;
  slug: string;
  count: number;
  children: Array<{ id: string; name: string; slug: string; count: number }>;
}

export async function getFacets() {
  const [catRows, subRows, storeRows, tagRows, categories] = await Promise.all([
    prisma.$queryRaw<Array<{ id: string; n: bigint }>>(Prisma.sql`
      SELECT p."categoryId" AS id, COUNT(*)::bigint AS n FROM "Deal" d JOIN "Product" p ON p.id = d."productId"
      WHERE ${LIVE_SQL} AND p."categoryId" IS NOT NULL GROUP BY 1`),
    prisma.$queryRaw<Array<{ id: string; n: bigint }>>(Prisma.sql`
      SELECT p."subcategoryId" AS id, COUNT(*)::bigint AS n FROM "Deal" d JOIN "Product" p ON p.id = d."productId"
      WHERE ${LIVE_SQL} AND p."subcategoryId" IS NOT NULL GROUP BY 1`),
    prisma.$queryRaw<Array<{ name: string; slug: string; n: bigint }>>(Prisma.sql`
      SELECT s.name, s.slug, COUNT(*)::bigint AS n FROM "Deal" d JOIN "Store" s ON s.id = d."storeId"
      WHERE ${LIVE_SQL} AND s.active = true GROUP BY 1, 2 ORDER BY n DESC LIMIT 30`),
    prisma.$queryRaw<Array<{ name: string; slug: string; n: bigint }>>(Prisma.sql`
      SELECT t.name, t.slug, COUNT(*)::bigint AS n FROM "Deal" d JOIN "DealTag" dt ON dt."dealId" = d.id JOIN "Tag" t ON t.id = dt."tagId"
      WHERE ${LIVE_SQL} GROUP BY 1, 2 ORDER BY n DESC, t.name ASC LIMIT 24`),
    prisma.category.findMany({ where: { active: true }, orderBy: [{ sortOrder: "asc" }, { name: "asc" }], select: { id: true, name: true, slug: true, parentId: true } }),
  ]);
  const catCount = new Map(catRows.map((r) => [r.id, Number(r.n)]));
  const subCount = new Map(subRows.map((r) => [r.id, Number(r.n)]));
  const tree: FacetCategory[] = categories
    .filter((c) => !c.parentId)
    .map((c) => ({
      id: c.id,
      name: c.name,
      slug: c.slug,
      count: catCount.get(c.id) ?? 0,
      children: categories.filter((s) => s.parentId === c.id).map((s) => ({ id: s.id, name: s.name, slug: s.slug, count: subCount.get(s.id) ?? 0 })),
    }));
  return {
    categories: tree,
    stores: [
      // Lojas principais sempre aparecem (mesmo sem ofertas no ar), depois as demais com ofertas
      ...MAIN_STORES.map((m) => {
        const row = storeRows.find((r) => r.slug === m.slug);
        return { name: m.name, slug: m.slug, count: row ? Number(row.n) : 0, domain: m.domain };
      }),
      ...storeRows.filter((r) => !MAIN_STORES.some((m) => m.slug === r.slug)).map((r) => ({ name: r.name, slug: r.slug, count: Number(r.n) })),
    ],
    tags: tagRows.map((r) => ({ name: r.name, slug: r.slug, count: Number(r.n) })),
  };
}
export type Facets = Awaited<ReturnType<typeof getFacets>>;

/** Sugestões da busca (autocomplete): ofertas no ar, categorias e tags. */
export async function searchSuggestions(rawQ: string) {
  const q = sanitizeText(rawQ, 60);
  if (q.length < 2) return { deals: [], categories: [], tags: [] };
  const [deals, categories, tags] = await Promise.all([
    prisma.deal.findMany({
      where: { AND: [liveDealWhere(), { OR: [{ title: { contains: q, mode: "insensitive" } }, { product: { title: { contains: q, mode: "insensitive" } } }] }] },
      select: { slug: true, title: true, promotionalPrice: true, product: { select: { imageUrl: true } } },
      orderBy: [{ featured: "desc" }, { clickCount: "desc" }, { publishedAt: "desc" }],
      take: 5,
    }),
    prisma.category.findMany({ where: { active: true, name: { contains: q, mode: "insensitive" } }, select: { name: true, slug: true }, take: 4 }),
    prisma.tag.findMany({ where: { name: { contains: q, mode: "insensitive" }, deals: { some: {} } }, select: { name: true, slug: true }, take: 5 }),
  ]);
  return {
    deals: deals.map((d) => ({ slug: d.slug, title: d.title, price: d.promotionalPrice.toString(), imageUrl: d.product.imageUrl })),
    categories,
    tags,
  };
}
