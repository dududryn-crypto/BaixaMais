import { Prisma, type DealAvailability, type DealStatus, type Platform } from "@prisma/client";
import { storeForHost } from "@/services/affiliate/url-tools";
import { prisma } from "@/lib/db/prisma";
import { sanitizeMultiline, sanitizeText } from "@/lib/security/sanitize";
import { discountPercent } from "@/lib/utils/money";
import { slugify, uniqueSlug } from "@/lib/utils/slug";
import { productRefFromUrl } from "@/services/products/product-ref";
import { storeSlugFromLinks } from "@/lib/store-name";
import { ENDED_AVAILABILITY, PUBLIC_AVAILABILITY, validateForPublish } from "@/services/ai/deal-validator";
import type { DealFormInput } from "@/lib/validation/schemas";
import { validateAffiliateStructure } from "@/services/affiliate/structure";
import { getSettings } from "@/services/settings/settings";

/** Critério único de "oferta ativa e visível" usado em todo o site público. */
export function liveDealWhere(now = new Date()): Prisma.DealWhereInput {
  return {
    status: { in: ["PUBLISHED", "SCHEDULED"] },
    publishedAt: { lte: now },
    availability: { in: PUBLIC_AVAILABILITY },
    curationStatus: { notIn: ["REJECTED", "SUSPENDED"] },
    OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
  };
}

export const publicDealSelect = {
  id: true,
  slug: true,
  title: true,
  summary: true,
  promotionalPrice: true,
  originalPrice: true,
  discountPercentage: true,
  affiliateLink: true,
  featured: true,
  isDemo: true,
  availability: true,
  publishedAt: true,
  priceConfirmedAt: true,
  updatedAt: true,
  product: { select: { imageUrl: true, platform: true, category: { select: { name: true, slug: true } } } },
  store: { select: { name: true, slug: true } },
} satisfies Prisma.DealSelect;

export type PublicDeal = Prisma.DealGetPayload<{ select: typeof publicDealSelect }>;

export type DealSort = "recent" | "discount" | "popular";

export async function listLiveDeals(opts: {
  featured?: boolean;
  categorySlug?: string;
  q?: string;
  sort?: DealSort;
  take?: number;
  skip?: number;
  minDiscount?: number;
}): Promise<{ items: PublicDeal[]; total: number }> {
  const where: Prisma.DealWhereInput = { AND: [liveDealWhere()] };
  const and = where.AND as Prisma.DealWhereInput[];
  if (opts.featured) and.push({ featured: true });
  if (opts.categorySlug)
    and.push({
      OR: [
        { product: { category: { slug: opts.categorySlug, active: true } } },
        { product: { subcategory: { slug: opts.categorySlug, active: true } } },
      ],
    });
  if (opts.minDiscount) and.push({ discountPercentage: { gte: opts.minDiscount } });
  if (opts.q) {
    const q = opts.q.trim().slice(0, 100);
    and.push({ OR: [{ title: { contains: q, mode: "insensitive" } }, { product: { title: { contains: q, mode: "insensitive" } } }] });
  }
  const orderBy: Prisma.DealOrderByWithRelationInput[] =
    opts.sort === "discount"
      ? [{ discountPercentage: { sort: "desc", nulls: "last" } }, { publishedAt: "desc" }]
      : opts.sort === "popular"
        ? [{ clickCount: "desc" }, { viewCount: "desc" }, { publishedAt: "desc" }]
        : [{ publishedAt: "desc" }];
  const [items, total] = await prisma.$transaction([
    prisma.deal.findMany({ where, select: publicDealSelect, orderBy, take: opts.take ?? 24, skip: opts.skip ?? 0 }),
    prisma.deal.count({ where }),
  ]);
  return { items, total };
}

/** Página individual: mostra também ofertas encerradas (com aviso), mas nunca rascunhos. */
export async function getPublicDealBySlug(slug: string) {
  const deal = await prisma.deal.findUnique({
    where: { slug },
    include: {
      product: { include: { category: true, subcategory: true } },
      store: true,
      tags: { include: { tag: true } },
    },
  });
  if (!deal) return null;
  const now = new Date();
  const visibleStatus = deal.status === "PUBLISHED" || deal.status === "SCHEDULED" || deal.status === "PAUSED" || deal.status === "UNPUBLISHED";
  if (!visibleStatus || !deal.publishedAt || deal.publishedAt > now) return null;
  // Despublicada pelo admin: não exibir
  if (deal.status === "UNPUBLISHED") return null;
  const isLive =
    (deal.status === "PUBLISHED" || deal.status === "SCHEDULED") &&
    deal.curationStatus !== "REJECTED" &&
    deal.curationStatus !== "SUSPENDED" &&
    PUBLIC_AVAILABILITY.includes(deal.availability) &&
    (!deal.expiresAt || deal.expiresAt > now);
  return { deal, isLive };
}

export async function relatedDeals(dealId: string, categoryId: string | null, take = 4) {
  return prisma.deal.findMany({
    where: { AND: [liveDealWhere(), { id: { not: dealId } }, categoryId ? { product: { categoryId } } : {}] },
    select: publicDealSelect,
    orderBy: [{ featured: "desc" }, { publishedAt: "desc" }],
    take,
  });
}

// ---------------------------------------------------------------------------
// Administração
// ---------------------------------------------------------------------------

export function affiliateCheck(platform: Platform, url: string | null) {
  if (!url) return { valid: false, warning: undefined as string | undefined, reason: "Sem link afiliado" };
  const r = validateAffiliateStructure(platform, url);
  return { valid: r.valid, warning: r.warning, reason: r.reason };
}

async function upsertTags(dealId: string, tagsCsv: string) {
  const names = [...new Set(tagsCsv.split(",").map((t) => sanitizeText(t, 40).toLowerCase()).filter((t) => t.length >= 2))].slice(0, 12);
  await prisma.dealTag.deleteMany({ where: { dealId } });
  for (const name of names) {
    const slug = slugify(name, 40);
    const tag = await prisma.tag.upsert({ where: { slug }, create: { name, slug }, update: {} });
    await prisma.dealTag.create({ data: { dealId, tagId: tag.id } });
  }
}

export async function recordAffiliateLink(dealId: string, productId: string, platform: Platform, originalUrl: string, affiliateUrl: string | null) {
  if (!affiliateUrl) return;
  const check = affiliateCheck(platform, affiliateUrl);
  const existing = await prisma.affiliateLink.findFirst({ where: { dealId, affiliateUrl } });
  if (existing) return;
  await prisma.affiliateLink.updateMany({ where: { dealId, status: "VALID" }, data: { status: "EXPIRED" } });
  await prisma.affiliateLink.create({
    data: {
      dealId,
      productId,
      platform,
      originalUrl,
      affiliateUrl,
      status: check.valid ? "VALID" : "INVALID",
      source: "MANUAL",
      validatedAt: new Date(),
    },
  });
}

function highlightsFromText(text: string): string[] {
  return text
    .split("\n")
    .map((l) => sanitizeText(l.replace(/^[-•*]\s*/, ""), 160))
    .filter((l) => l.length >= 3)
    .slice(0, 8);
}

export async function updateDealFromForm(dealId: string, input: DealFormInput, actorId: string) {
  const deal = await prisma.deal.findUniqueOrThrow({ where: { id: dealId }, include: { product: true } });
  const priceChanged = !deal.promotionalPrice.equals(input.promotionalPrice);
  const linkSlug = storeSlugFromLinks(input.originalLink, input.affiliateLink);
  const linkStore = linkSlug ? await prisma.store.findUnique({ where: { slug: linkSlug }, select: { id: true } }) : null;
  const discount = discountPercent(input.originalPrice, input.promotionalPrice);
  await prisma.$transaction(async (tx) => {
    await tx.deal.update({
      where: { id: dealId },
      data: {
        ...(linkStore ? { storeId: linkStore.id } : {}),
        title: sanitizeText(input.title, 160),
        description: sanitizeMultiline(input.description) || null,
        summary: sanitizeText(input.summary, 400) || null,
        highlights: highlightsFromText(input.highlights),
        promotionalPrice: new Prisma.Decimal(input.promotionalPrice),
        originalPrice: input.originalPrice ? new Prisma.Decimal(input.originalPrice) : null,
        discountPercentage: discount === null ? null : new Prisma.Decimal(discount.toFixed(2)),
        affiliateLink: input.affiliateLink,
        originalLink: input.originalLink,
        featured: input.featured,
        couponCode: input.couponCode,
        couponDescription: input.couponCode ? sanitizeText(input.couponDescription ?? "", 200) || null : null,
        expiresAt: input.expiresAt,
        // Quem edita o preço acabou de conferi-lo na loja
        ...(priceChanged ? { priceConfirmedAt: new Date() } : {}),
        ...(input.publishedAt && deal.status === "SCHEDULED" ? { publishedAt: input.publishedAt } : {}),
      },
    });
    await tx.product.update({
      where: { id: deal.productId },
      data: { categoryId: input.categoryId, subcategoryId: input.subcategoryId, ...(input.imageUrl ? { imageUrl: input.imageUrl } : {}) },
    });
    if (priceChanged) {
      await tx.priceHistory.create({
        data: {
          productId: deal.productId,
          price: new Prisma.Decimal(input.promotionalPrice),
          regularPrice: input.originalPrice ? new Prisma.Decimal(input.originalPrice) : null,
          source: "MANUAL",
          confidence: "UNAVAILABLE",
        },
      });
    }
  });
  await upsertTags(dealId, input.tags);
  await recordAffiliateLink(dealId, deal.productId, deal.product.platform, input.originalLink, input.affiliateLink);
  await prisma.dealStatusHistory.create({ data: { dealId, reason: "Oferta editada.", actor: actorId } });
  // Avisa quem salvou a oferta, se o preço baixou (só para ofertas no ar)
  if (priceChanged && deal.status === "PUBLISHED" && PUBLIC_AVAILABILITY.includes(deal.availability) && deal.curationStatus !== "REJECTED" && deal.curationStatus !== "SUSPENDED") {
    const { onDealPriceChanged } = await import("@/services/lists/lists");
    await onDealPriceChanged(dealId, input.promotionalPrice).catch((e) => console.error("[ofertas] Aviso de preço falhou:", (e as Error).message));
  }
}

/** Cadastro manual de oferta. */
export async function createManualDeal(input: DealFormInput, actorId: string) {
  let platform: Platform = "OTHER";
  try {
    platform = storeForHost(new URL(input.originalLink).hostname)?.platform ?? "OTHER";
  } catch {
    /* URL já validada pelo formulário */
  }
  const normalized = productRefFromUrl(platform, input.originalLink);
  const externalId = normalized?.externalId ?? `manual-${Date.now().toString(36)}`;
  const existing = await prisma.product.findUnique({ where: { platform_externalProductId: { platform, externalProductId: externalId } } });
  // Loja pelo link (Mercado Livre, Amazon, Shopee, Magalu); senão, a loja da plataforma
  const linkSlug = storeSlugFromLinks(input.originalLink, input.affiliateLink);
  const store =
    (linkSlug ? await prisma.store.findUnique({ where: { slug: linkSlug } }) : null) ??
    (await prisma.store.findFirst({ where: { platform, active: true } }));
  // Produto já cadastrado (mesmo link): aplica a categoria/imagem escolhidas agora
  if (existing) {
    await prisma.product.update({
      where: { id: existing.id },
      data: { categoryId: input.categoryId, subcategoryId: input.subcategoryId, ...(input.imageUrl ? { imageUrl: input.imageUrl } : {}) },
    });
  }
  const product =
    existing ??
    (await prisma.product.create({
      data: {
        title: sanitizeText(input.title, 160),
        slug: await uniqueSlug(input.title, async (s) => Boolean(await prisma.product.findUnique({ where: { slug: s } }))),
        platform,
        externalProductId: externalId,
        externalIdKind: normalized?.idKind ?? "item",
        permalink: input.originalLink,
        imageUrl: input.imageUrl,
        categoryId: input.categoryId,
        subcategoryId: input.subcategoryId,
        storeId: store?.id ?? null,
      },
    }));
  const slug = await uniqueSlug(input.title, async (s) => Boolean(await prisma.deal.findUnique({ where: { slug: s } })));
  const discount = discountPercent(input.originalPrice, input.promotionalPrice);
  const deal = await prisma.deal.create({
    data: {
      productId: product.id,
      storeId: store?.id ?? null,
      slug,
      origin: "manual",
      title: sanitizeText(input.title, 160),
      description: sanitizeMultiline(input.description) || null,
      summary: sanitizeText(input.summary, 400) || null,
      highlights: highlightsFromText(input.highlights),
      promotionalPrice: new Prisma.Decimal(input.promotionalPrice),
      originalPrice: input.originalPrice ? new Prisma.Decimal(input.originalPrice) : null,
      discountPercentage: discount === null ? null : new Prisma.Decimal(discount.toFixed(2)),
      affiliateLink: input.affiliateLink,
      originalLink: input.originalLink,
      featured: input.featured,
      couponCode: input.couponCode,
      couponDescription: input.couponCode ? sanitizeText(input.couponDescription ?? "", 200) || null : null,
      expiresAt: input.expiresAt,
      status: "DRAFT",
      // Cadastro manual: o administrador confirma que o produto está à venda
      availability: "ACTIVE",
      priceConfirmedAt: new Date(),
    },
  });
  await prisma.priceHistory.create({
    data: { productId: product.id, price: new Prisma.Decimal(input.promotionalPrice), source: "MANUAL", confidence: "UNAVAILABLE" },
  });
  await upsertTags(deal.id, input.tags);
  await recordAffiliateLink(deal.id, product.id, platform, input.originalLink, input.affiliateLink);
  await prisma.dealStatusHistory.create({ data: { dealId: deal.id, toStatus: "DRAFT", reason: "Oferta criada manualmente.", actor: actorId } });
  return deal;
}

export type DealAction = "publish" | "unpublish" | "pause" | "resume" | "schedule" | "feature" | "unfeature";

export async function applyDealAction(dealId: string, action: DealAction, actorId: string, scheduleAt?: Date | null) {
  const deal = await prisma.deal.findUniqueOrThrow({ where: { id: dealId }, include: { product: true } });
  const now = new Date();
  let data: Prisma.DealUpdateInput = {};
  let toStatus: DealStatus | undefined;

  if (action === "publish" || action === "schedule" || action === "resume") {
    // Curadoria: recusada/suspensa precisa ser aprovada ou reativada antes
    if (deal.curationStatus === "REJECTED" || deal.curationStatus === "SUSPENDED") {
      return {
        ok: false as const,
        errors: [`A curadoria ${deal.curationStatus === "REJECTED" ? "recusou" : "suspendeu"} esta oferta${deal.suspendedReason ? `: ${deal.suspendedReason}` : ""}. Aprove ou reative em Curadoria antes de publicar.`],
        warnings: [],
      };
    }
    if (deal.expiresAt && deal.expiresAt <= now) {
      return { ok: false as const, errors: ["O prazo da oferta já venceu. Altere ou apague o campo “Expira em”, salve e publique de novo."], warnings: [] };
    }
    const settings = await getSettings();
    // Regra do administrador: sem link de afiliado, pode publicar com o link original da loja
    const useOriginal = !deal.affiliateLink && settings["affiliate.fallback"] === "ORIGINAL";
    const aff = useOriginal ? { valid: true, warning: undefined, reason: undefined } : affiliateCheck(deal.product.platform, deal.affiliateLink);
    const report = validateForPublish(
      {
        title: deal.title,
        promotionalPrice: deal.promotionalPrice.toString(),
        originalPrice: deal.originalPrice?.toString() ?? null,
        affiliateLink: useOriginal ? deal.originalLink : deal.affiliateLink,
        affiliateLinkValid: aff.valid,
        originalLink: deal.originalLink,
        // Publicar = a equipe confirma que o produto está à venda
        availability: "ACTIVE",
        priceConfirmedAt: deal.priceConfirmedAt,
        isDemo: deal.isDemo,
      },
      now,
    );
    if (!report.ok) return { ok: false as const, errors: report.errors, warnings: report.warnings };

    if (action === "schedule") {
      if (!scheduleAt || scheduleAt <= now) return { ok: false as const, errors: ["Informe uma data futura para agendar."], warnings: [] };
      toStatus = "SCHEDULED";
      data = { status: toStatus, publishedAt: scheduleAt };
    } else {
      toStatus = "PUBLISHED";
      data = { status: toStatus, publishedAt: action === "resume" && deal.publishedAt ? deal.publishedAt : now };
    }
    const wasOff = deal.availability !== "ACTIVE" && deal.availability !== "PRICE_CHANGED";
    const extra: Prisma.DealUpdateInput = {
      // Esgotada, encerrada ou sem verificação: volta a valer, porque a equipe conferiu ao publicar
      ...(wasOff
        ? { availability: "ACTIVE" as DealAvailability, priceConfirmedAt: now, pendingAvailability: null, pendingSince: null, consecutiveCheckFailures: 0, endedAt: null, endedReason: null }
        : {}),
      originalLinkAllowed: useOriginal,
      // Publicar uma oferta em revisão = aprovação manual do administrador
      ...(deal.curationStatus === "REVIEW" || deal.curationStatus === "PENDING" ? { curationStatus: "APPROVED" as const, curatedAt: now } : {}),
      // Preço de referência para detectar aumento incompatível depois de publicada
      curationReasons: {
        ...(deal.curationReasons && typeof deal.curationReasons === "object" && !Array.isArray(deal.curationReasons) ? (deal.curationReasons as Prisma.JsonObject) : { reasons: [] }),
        basePrice: deal.promotionalPrice.toString(),
      },
    };
    await prisma.$transaction([
      prisma.deal.update({ where: { id: dealId }, data: { ...data, ...extra } }),
      prisma.dealStatusHistory.create({ data: { dealId, fromStatus: deal.status, toStatus, reason: `Ação: ${action}.`, actor: actorId } }),
    ]);
    if (action !== "schedule" && deal.publishedAt && ENDED_AVAILABILITY.includes(deal.availability) && deal.availability !== "UNKNOWN") {
      const { onDealBackInStock } = await import("@/services/lists/lists");
      await onDealBackInStock(dealId).catch((e) => console.error("[ofertas] Aviso de retorno falhou:", (e as Error).message));
    }
    return { ok: true as const, errors: [], warnings: report.warnings };
  }

  if (action === "unpublish") toStatus = "UNPUBLISHED";
  if (action === "pause") toStatus = "PAUSED";
  if (action === "feature" || action === "unfeature") {
    await prisma.deal.update({ where: { id: dealId }, data: { featured: action === "feature" } });
    return { ok: true as const, errors: [], warnings: [] };
  }
  await prisma.$transaction([
    prisma.deal.update({ where: { id: dealId }, data: { status: toStatus } }),
    prisma.dealStatusHistory.create({ data: { dealId, fromStatus: deal.status, toStatus, reason: `Ação: ${action}.`, actor: actorId } }),
  ]);
  return { ok: true as const, errors: [], warnings: [] };
}

/** Exclusão: remove a oferta e seus eventos. */
export async function deleteDeal(dealId: string) {
  await prisma.radarCandidate.updateMany({ where: { dealId }, data: { dealId: null } });
  await prisma.deal.delete({ where: { id: dealId } });
}
