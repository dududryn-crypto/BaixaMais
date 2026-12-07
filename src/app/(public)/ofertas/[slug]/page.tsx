import { AlertButton, CartButton } from "@/components/lists/save-buttons";
import { storeDisplayName, storeProfile } from "@/lib/store-name";
import { StoreBadge } from "@/components/products/store-badge";
import { CouponChip, WhatsAppShare } from "@/components/community/deal-actions";
import { WhatsAppGroupCta } from "@/components/layout/whatsapp";
import { FeaturedStores } from "@/components/stores/featured-stores";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AlertTriangle, CheckCircle2, Clock, CreditCard, Eye, Truck } from "lucide-react";
import { getPublicDealBySlug } from "@/services/products/deals";
import { getFeedDealsByIds, computeBadges, isLowestRecorded } from "@/services/products/feed";
import { listComments, myReaction } from "@/services/community/community";
import { getSettings } from "@/services/settings/settings";
import { prisma } from "@/lib/db/prisma";
import { analyzePriceHistory } from "@/services/ai/price-analyzer";
import { formatBRL, toCents } from "@/lib/utils/money";
import { formatDateTime, formatDate } from "@/lib/utils/format";
import { relativeTime } from "@/lib/feed/types";
import { currentVisitorHash } from "@/lib/security/visitor";
import { siteConfig } from "@/config/site";
import { ProductGallery } from "@/components/products/product-image";
import { displayUrl } from "@/services/images/image-store";
import { PriceHistoryChart, PriceMeter, PriceVerdictBar } from "@/components/products/price-history";
import { BuyButton, ViewTracker } from "@/components/products/tracking";
import { Notice } from "@/components/ui/primitives";
import { OfferBadge, OfferCard } from "@/components/feed/offer-card";
import { ReactionButtons } from "@/components/community/reactions";
import { CommentsPanel } from "@/components/community/comments";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ slug: string }> };

const ENDED_TEXT: Record<string, string> = {
  OUT_OF_STOCK: "O produto ficou sem estoque na loja.",
  UNAVAILABLE: "O anúncio não está mais disponível na loja.",
  EXPIRED: "A promoção terminou.",
  PAUSED: "O anúncio foi pausado pelo vendedor.",
  UNKNOWN: "Não conseguimos confirmar a disponibilidade desta oferta.",
  ERROR: "Não conseguimos confirmar a disponibilidade desta oferta no momento.",
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const found = await getPublicDealBySlug(slug);
  if (!found) return { title: "Oferta não encontrada", robots: { index: false } };
  const { deal, isLive } = found;
  const desc =
    deal.summary ??
    `${deal.title} por ${formatBRL(deal.promotionalPrice.toString())} na ${storeDisplayName({ originalLink: deal.originalLink, affiliateLink: deal.affiliateLink, storeName: deal.store?.name, fallback: "loja" })}. Veja o histórico de preço antes de comprar.`;
  return {
    title: deal.title,
    description: desc.slice(0, 160),
    alternates: { canonical: `/ofertas/${deal.slug}` },
    robots: { index: isLive && !deal.isDemo, follow: true },
    openGraph: { title: deal.title, description: desc.slice(0, 200), images: deal.product.imageUrl ? [deal.product.imageUrl] : undefined, type: "article" },
  };
}

function SectionTitle({ children }: { children: React.ReactNode }) {
  return <h2 className="text-lg font-extrabold">{children}</h2>;
}

export default async function DealPage({ params }: Props) {
  const { slug } = await params;
  const found = await getPublicDealBySlug(slug);
  if (!found) notFound();
  const { deal, isLive } = found;
  const visitor = await currentVisitorHash();
  const tagIds = deal.tags.map((t) => t.tagId);
  const { category, subcategory } = deal.product;

  const [history, images, comments, mine, settings, similar, related] = await Promise.all([
    prisma.priceHistory.findMany({
      where: { productId: deal.productId, recordedAt: { gte: new Date(Date.now() - 180 * 86_400_000) } },
      orderBy: { recordedAt: "asc" },
      select: { price: true, recordedAt: true, promotionalPrice: true },
    }),
    prisma.productImage.findMany({ where: { productId: deal.productId }, orderBy: { position: "asc" } }),
    listComments(deal.id, visitor),
    myReaction(deal.id, visitor),
    getSettings(),
    // Semelhantes: mesma subcategoria ou tags em comum
    subcategory || tagIds.length
      ? getFeedDealsByIds(
          {
            id: { not: deal.id },
            OR: [...(subcategory ? [{ product: { subcategoryId: subcategory.id } }] : []), ...(tagIds.length ? [{ tags: { some: { tagId: { in: tagIds } } } }] : [])],
          },
          4,
          [{ featured: "desc" }, { likeCount: "desc" }, { publishedAt: "desc" }],
        )
      : Promise.resolve([]),
    // Relacionadas: mesma categoria principal (ou as mais recentes, se não houver categoria)
    getFeedDealsByIds({ id: { not: deal.id }, ...(category ? { product: { categoryId: category.id } } : {}) }, 9),
  ]);
  const similarIds = new Set(similar.map((d) => d.id));
  const relatedList = related.filter((d) => !similarIds.has(d.id)).slice(0, 8);

  const galleryBase = images.length ? images.map(displayUrl) : [];
  const main = deal.product.imageUrl;
  // Imagem escolhida no painel (enviada ou link) aparece primeiro, mesmo com galeria importada
  const gallery = main ? [main, ...galleryBase.filter((u) => u !== main)] : galleryBase;
  const points = history.map((h) => ({ price: h.price.toString(), recordedAt: h.recordedAt, promotional: h.promotionalPrice !== null }));
  const stats = analyzePriceHistory(points.map((p) => ({ ...p, isPromotional: p.promotional })), deal.promotionalPrice.toString());
  const highlights = Array.isArray(deal.highlights) ? (deal.highlights as unknown[]).filter((h): h is string => typeof h === "string") : [];
  // Desconto só aparece quando comprovado (curadoria pode escondê-lo)
  const originalPrice = deal.originalPrice && Number(deal.originalPrice) > Number(deal.promotionalPrice) ? deal.originalPrice : null;
  const discount = originalPrice ? Math.round((1 - Number(deal.promotionalPrice) / Number(originalPrice)) * 100) : null;
  const savings = originalPrice ? Number(originalPrice) - Number(deal.promotionalPrice) : null;
  const buyHref = deal.isDemo ? null : deal.affiliateLink ?? (deal.originalLinkAllowed ? deal.originalLink : null);
  const store = storeDisplayName({ originalLink: deal.originalLink, affiliateLink: deal.affiliateLink, storeName: deal.store?.name, fallback: "Loja" });
  const profile = storeProfile(store);
  const storeColor = profile?.color ?? "#2563EA";
  const groupUrl = settings["community.whatsappGroupUrl"];
  // A pessoa que está vendo a página também conta (o registro da visita chega logo depois)
  const views = deal.viewCount + 1;
  const firstAt = history.at(0)?.recordedAt;
  const lastAt = history.at(-1)?.recordedAt;
  const spanDays = firstAt && lastAt ? (lastAt.getTime() - firstAt.getTime()) / 86_400_000 : 0;
  const minCents = history.length ? Math.min(...history.map((h) => toCents(h.price.toString()) ?? Infinity)) : null;
  const lowest = isLowestRecorded(toCents(deal.promotionalPrice.toString()), { minCents, count: history.length, spanDays });
  const badges = isLive ? computeBadges(deal, lowest).filter((b) => b !== "demonstracao") : [];

  const jsonLd =
    isLive && !deal.isDemo
      ? {
          "@context": "https://schema.org",
          "@type": "Product",
          name: deal.title,
          image: deal.product.imageUrl ?? undefined,
          offers: {
            "@type": "Offer",
            price: deal.promotionalPrice.toString(),
            priceCurrency: deal.currency,
            availability: "https://schema.org/InStock",
            url: `${siteConfig.url}/ofertas/${deal.slug}`,
            seller: { "@type": "Organization", name: store },
          },
        }
      : null;

  return (
    <div className="mx-auto max-w-7xl px-3 pb-14 pt-4 sm:px-6 sm:pt-5">
      <ViewTracker dealId={deal.id} />
      {jsonLd && <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }} />}

      <nav aria-label="Trilha" className="mb-4 flex flex-wrap items-center gap-x-1.5 text-sm text-muted">
        <Link href="/" className="hover:text-ink">Início</Link>
        <span aria-hidden>/</span>
        {category ? <Link href={`/categorias/${category.slug}`} className="hover:text-ink">{category.name}</Link> : <Link href="/ofertas" className="hover:text-ink">Ofertas</Link>}
        {subcategory && (
          <>
            <span aria-hidden>/</span>
            <Link href={`/categorias/${subcategory.slug}`} className="hover:text-ink">{subcategory.name}</Link>
          </>
        )}
      </nav>

      {!isLive && (
        <div className="mb-4">
          <Notice tone="warn" title="Oferta encerrada">
            {deal.curationStatus === "SUSPENDED" || deal.curationStatus === "REJECTED"
              ? "Esta oferta foi retirada do ar porque deixou de atender aos nossos critérios (preço, disponibilidade ou link)."
              : ENDED_TEXT[deal.availability] ?? (deal.status === "PAUSED" ? "Esta oferta foi pausada." : "Esta oferta não está mais ativa.")}
            {deal.endedAt && ` Encerrada em ${formatDate(deal.endedAt)}.`} Os preços abaixo são da última conferência.
            {(similar.length > 0 || relatedList.length > 0) && " Veja ofertas parecidas mais abaixo."}
          </Notice>
        </div>
      )}
      {deal.isDemo && (
        <div className="mb-4">
          <Notice tone="info" title="Oferta de demonstração">
            Este conteúdo existe só para mostrar o layout do site. Produto, preços e loja não são reais.
          </Notice>
        </div>
      )}

      <article className="rounded-2xl border border-line bg-surface p-4 sm:p-6">
        <h1 className="font-sans text-xl font-bold leading-snug tracking-normal text-ink sm:text-[1.55rem]">{deal.title}</h1>
        {badges.length > 0 && (
          <div className="mt-2 flex flex-wrap gap-1">
            {badges.map((b) => (
              <OfferBadge key={b} badge={b} />
            ))}
          </div>
        )}

        <div className="mt-5 grid gap-6 lg:grid-cols-[minmax(0,34rem)_minmax(0,1fr)] lg:gap-8">
          {/* Coluna da oferta */}
          <div className="min-w-0">
            <div className="overflow-hidden rounded-xl border border-line">
              <div className="border-b border-line-soft">
                <PriceVerdictBar stats={stats} />
              </div>
              <div className="px-4 pb-4 pt-6">
                <div className="relative mx-auto max-w-[22rem] rounded-2xl border-[3px] p-1.5" style={{ borderColor: storeColor }}>
                  <div className="absolute left-1/2 top-0 z-10 -translate-x-1/2 -translate-y-1/2">
                    <StoreBadge name={store} size="md" />
                  </div>
                  <ProductGallery images={gallery} alt={deal.title} dimmed={!isLive} />
                </div>
              </div>
            </div>

            {/* Ações principais */}
            <div className="mt-3 flex flex-wrap items-center gap-2 sm:flex-nowrap">
              <ReactionButtons dealId={deal.id} likes={deal.likeCount} dislikes={deal.dislikeCount} mine={mine} size="md" />
              <div className="flex min-w-0 flex-1 items-center justify-end gap-2">
                {isLive && deal.couponCode && <CouponChip code={deal.couponCode} />}
                {isLive && buyHref ? (
                  <BuyButton dealId={deal.id} href={buyHref} source="oferta" className="h-11 min-w-[10rem] flex-1 justify-center rounded-xl sm:flex-none">
                    Ir à loja
                  </BuyButton>
                ) : (
                  <span className="inline-flex h-11 items-center rounded-xl bg-slate-100 px-4 text-sm text-muted">
                    {deal.isDemo ? "Demonstração" : "Indisponível"}
                  </span>
                )}
              </div>
            </div>
            {isLive && deal.couponCode && deal.couponDescription && <p className="mt-1.5 text-right text-xs text-muted">{deal.couponDescription}</p>}

            <div className="mt-3 flex items-center justify-between gap-3 text-sm">
              <p className="min-w-0 truncate text-ink-soft">
                Vendido por: <span className="font-bold text-ink">{deal.product.sellerName ?? store}</span>
              </p>
              {deal.publishedAt && (
                <time className="inline-flex shrink-0 items-center gap-1 text-xs text-muted" dateTime={deal.publishedAt.toISOString()} title={formatDateTime(deal.publishedAt)}>
                  <Clock className="size-3.5" aria-hidden /> {relativeTime(deal.publishedAt.toISOString())}
                </time>
              )}
            </div>

            <div className="mt-3 flex flex-wrap items-end justify-between gap-3">
              <div>
                {originalPrice && (
                  <p className="tabular text-sm text-muted">
                    De <span className="line-through">{formatBRL(originalPrice.toString())}</span> por
                  </p>
                )}
                <div className="flex flex-wrap items-baseline gap-x-2.5">
                  <span className={`tabular font-display text-[2.2rem] font-extrabold leading-none ${isLive ? "text-brand-500" : "text-muted"}`}>
                    {formatBRL(deal.promotionalPrice.toString())}
                  </span>
                  {discount !== null && discount >= 1 && <span className="price-tag tabular text-xs"><span className="sr-only">menos </span>{discount}% OFF</span>}
                </div>
                {savings !== null && savings > 0 && (
                  <p className="tabular mt-1 text-sm font-semibold text-good">Você economiza {formatBRL(savings.toFixed(2))}</p>
                )}
              </div>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 px-3 py-1.5 text-xs font-semibold text-ink-soft" title="Visualizações desta oferta">
                <Eye className="size-3.5 text-brand-600" aria-hidden />
                {views.toLocaleString("pt-BR")} {views === 1 ? "pessoa viu" : "pessoas viram"}
              </span>
            </div>

            {(deal.installmentsText || deal.freeShipping) && (
              <ul className="mt-2 space-y-1 text-sm text-ink-soft">
                {deal.installmentsText && (
                  <li className="flex items-center gap-2"><CreditCard className="size-4 text-muted" aria-hidden /> {deal.installmentsText}</li>
                )}
                {deal.freeShipping && (
                  <li className="flex items-center gap-2"><Truck className="size-4 text-good" aria-hidden /> Frete grátis informado pela loja</li>
                )}
              </ul>
            )}

            <div className="mt-5 flex flex-wrap items-center justify-between gap-2">
              <AlertButton dealId={deal.id} label={deal.title.split(" ").slice(0, 3).join(" ").toLowerCase()} className="max-w-full" />
              <div className="flex items-center gap-1">
                <CartButton dealId={deal.id} disabled={!isLive} />
                <WhatsAppShare title={deal.title} />
              </div>
            </div>

            <p className="mt-3 flex items-center gap-1.5 text-xs text-muted">
              <Clock className="size-3.5 shrink-0" aria-hidden />
              {deal.priceConfirmedAt ? <>Preço conferido pela equipe em {formatDateTime(deal.priceConfirmedAt)}</> : <>Preço informado em {formatDate(deal.updatedAt)}; confira na loja</>}
            </p>
          </div>

          {/* Comentários ao lado */}
          <div className="min-w-0 lg:max-h-[44rem] lg:overflow-y-auto lg:pr-1 [scrollbar-width:thin]">
            <CommentsPanel
              dealId={deal.id}
              initial={comments}
              enabled={settings["community.enabled"]}
              moderated={settings["community.moderation"] === "PRE"}
              likes={deal.likeCount}
              dislikes={deal.dislikeCount}
              pinned={groupUrl ? { text: `📱 Receba as melhores ofertas ${profile ? `da ${profile.fullName}` : "do dia"} antes que acabem!`, url: groupUrl, label: "Entrar no grupo" } : null}
            />
          </div>
        </div>
      </article>

      <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,1fr)_19rem]">
        <div className="min-w-0 space-y-8">
          <WhatsAppGroupCta url={groupUrl} />
      {similar.length > 0 && (
        <section aria-labelledby="semelhantes">
          <h2 id="semelhantes" className="mb-3 text-lg font-extrabold">{isLive ? "Outras ofertas que você pode gostar" : "Ofertas parecidas ainda ativas"}</h2>
          <div className="grid grid-cols-2 gap-2.5 sm:gap-3 md:grid-cols-3">
            {similar.map((d) => (
              <OfferCard key={d.id} deal={d} />
            ))}
          </div>
        </section>
      )}

      {relatedList.length > 0 && (
        <section aria-labelledby="relacionadas">
          <div className="mb-3 flex items-baseline justify-between gap-3">
            <h2 id="relacionadas" className="text-lg font-extrabold">{category ? `Mais ofertas em ${category.name}` : "Ofertas recentes"}</h2>
            <Link href={category ? `/categorias/${category.slug}` : "/ofertas"} className="shrink-0 text-sm font-semibold text-brand-700 hover:underline">
              Ver todas
            </Link>
          </div>
          <div className="grid gap-2.5 md:grid-cols-2">
            {relatedList.map((d) => (
              <OfferCard key={d.id} deal={d} variant="row" />
            ))}
          </div>
        </section>
      )}
      <div className="space-y-5">
          {deal.summary && (
            <p className="rounded-xl bg-brand-50 px-4 py-3 text-[0.95rem] leading-relaxed text-ink-soft">{deal.summary}</p>
          )}

          {/* Histórico */}
          <section className="rounded-xl border border-line bg-surface p-4 sm:p-5">
            <SectionTitle>Histórico de preço</SectionTitle>
            <p className="mt-0.5 text-sm text-muted">Registros feitos por nós na loja nos últimos 180 dias.</p>
            <div className="mt-4 space-y-4">
              <PriceMeter stats={stats} />
              <PriceHistoryChart points={points} />
              {stats.points > 0 && (
                <dl className="tabular grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
                  <div><dt className="text-muted">Atual</dt><dd className="font-semibold">{formatBRL(stats.current)}</dd></div>
                  <div><dt className="text-muted">Menor</dt><dd className="font-semibold">{formatBRL(stats.min)}</dd></div>
                  <div><dt className="text-muted">Maior</dt><dd className="font-semibold">{formatBRL(stats.max)}</dd></div>
                  <div><dt className="text-muted">Média</dt><dd className="font-semibold">{formatBRL(stats.average)}</dd></div>
                </dl>
              )}
            </div>
          </section>

          {/* Descrição e informações */}
          <section className="rounded-xl border border-line bg-surface p-4 sm:p-5">
            <SectionTitle>Sobre o produto</SectionTitle>
            {highlights.length > 0 && (
              <ul className="mt-3 space-y-1.5">
                {highlights.map((h, i) => (
                  <li key={i} className="flex gap-2 text-sm text-ink-soft">
                    <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-good" aria-hidden />
                    {h}
                  </li>
                ))}
              </ul>
            )}
            {deal.description && <div className="mt-3 max-w-[70ch] whitespace-pre-line text-sm leading-relaxed text-ink-soft">{deal.description}</div>}
            {!deal.description && highlights.length === 0 && <p className="mt-2 text-sm text-muted">A loja não informou uma descrição para este produto.</p>}

            <dl className="mt-5 grid gap-x-6 gap-y-2 border-t border-line-soft pt-4 text-sm sm:grid-cols-2">
              <div className="flex justify-between gap-3"><dt className="text-muted">Loja</dt><dd className="text-right font-medium">{store}</dd></div>
              {category && (
                <div className="flex justify-between gap-3"><dt className="text-muted">Categoria</dt><dd className="text-right"><Link className="font-medium hover:text-brand-700" href={`/categorias/${category.slug}`}>{category.name}</Link></dd></div>
              )}
              {subcategory && (
                <div className="flex justify-between gap-3"><dt className="text-muted">Subcategoria</dt><dd className="text-right"><Link className="font-medium hover:text-brand-700" href={`/categorias/${subcategory.slug}`}>{subcategory.name}</Link></dd></div>
              )}
              {deal.product.sellerName && <div className="flex justify-between gap-3"><dt className="text-muted">Vendedor</dt><dd className="text-right font-medium">{deal.product.sellerName}</dd></div>}
              {deal.publishedAt && <div className="flex justify-between gap-3"><dt className="text-muted">Publicada em</dt><dd className="tabular text-right font-medium">{formatDateTime(deal.publishedAt)}</dd></div>}
              {deal.priceConfirmedAt && <div className="flex justify-between gap-3"><dt className="text-muted">Última conferência</dt><dd className="tabular text-right font-medium">{formatDateTime(deal.priceConfirmedAt)}</dd></div>}
            </dl>

            {deal.tags.length > 0 && (
              <ul className="mt-4 flex flex-wrap gap-1.5">
                {deal.tags.map((t) => (
                  <li key={t.tagId}>
                    <Link href={`/busca?tag=${t.tag.slug}`} className="inline-flex h-7 items-center rounded-full bg-slate-100 px-2.5 text-xs text-ink-soft hover:bg-brand-50 hover:text-brand-700">
                      #{t.tag.name}
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <div className="flex gap-2 rounded-lg bg-warn-soft px-3 py-2.5 text-xs leading-relaxed text-[#78350f]">
            <AlertTriangle className="mt-0.5 size-3.5 shrink-0" aria-hidden />
            <span>
              Preço e disponibilidade são definidos pela loja e podem mudar a qualquer momento. O valor final é o exibido na loja. {siteConfig.affiliateDisclosure}
            </span>
          </div>
      </div>

        </div>
        <aside className="min-w-0">
          <div className="lg:sticky lg:top-[7.5rem]">
            <FeaturedStores variant="list" />
          </div>
        </aside>
      </div>
    </div>
  );
}
