import Link from "next/link";
import { getFacets, getFeed, getFeedDealsByIds, parseFeedParams } from "@/services/products/feed";
import { FeedView } from "@/components/feed/feed-view";
import { OfferCard } from "@/components/feed/offer-card";
import { activeBanners } from "@/services/banners/banners";
import { BannerCarousel } from "@/components/banners/banner-carousel";
import { BannerStrip } from "@/components/banners/banner-blocks";
import { FeaturedStores } from "@/components/stores/featured-stores";

export const dynamic = "force-dynamic";

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export default async function HomePage({ searchParams }: Props) {
  const filters = parseFeedParams(await searchParams);
  const filtered = Boolean(filters.q || filters.categoria || filters.loja || filters.tag || filters.min || filters.max || filters.desconto || filters.cupom || filters.frete || filters.pagina > 1);
  const [page, facets, picks, carousel, strip] = await Promise.all([
    getFeed(filters),
    getFacets(),
    filtered ? Promise.resolve([]) : getFeedDealsByIds({ featured: true, availability: { in: ["ACTIVE", "PRICE_CHANGED"] } }, 4, [{ publishedAt: "desc" }]),
    filtered ? Promise.resolve([]) : activeBanners("HOME_CAROUSEL", 8),
    filtered ? Promise.resolve([]) : activeBanners("HOME_STRIP", 3),
  ]);

  return (
    <div className="mx-auto max-w-7xl px-3 pb-14 pt-5 sm:px-6 sm:pt-6">
      <BannerCarousel banners={carousel} />
      <BannerStrip banners={strip} />
      {!filtered && <FeaturedStores variant="grid" className="mb-8" />}
      <h1 className="sr-only">BaixaMais: ofertas conferidas para quem quer pagar menos</h1>

      {picks.length > 0 && (
        <section className="mb-8" aria-labelledby="destaques-titulo">
          <div className="mb-3 flex items-baseline justify-between">
            <h2 id="destaques-titulo" className="text-lg font-extrabold">Escolhas da equipe</h2>
            <Link href="/ofertas" className="text-sm font-semibold text-brand-700 hover:underline">
              Ver todas
            </Link>
          </div>
          <div className="grid gap-2.5 sm:grid-cols-2 xl:grid-cols-4">
            {picks.map((d) => (
              <OfferCard key={d.id} deal={d} variant="row" />
            ))}
          </div>
        </section>
      )}

      <FeedView basePath="/" filters={filters} page={page} facets={facets} />

      {!filtered && facets.tags.length > 0 && (
        <section className="mt-12 border-t border-line pt-6" aria-labelledby="tags-titulo">
          <h2 id="tags-titulo" className="mb-3 text-lg font-extrabold">Buscados com frequência</h2>
          <ul className="flex flex-wrap gap-1.5">
            {facets.tags.map((t) => (
              <li key={t.slug}>
                <Link href={`/busca?tag=${t.slug}`} className="inline-flex h-8 items-center gap-1.5 rounded-full bg-white px-3 text-sm text-ink-soft ring-1 ring-line hover:text-brand-700 hover:ring-brand-400">
                  #{t.name} <span className="tabular text-xs text-muted">{t.count}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
