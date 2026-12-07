import type { Metadata } from "next";
import { getFacets, getFeed, parseFeedParams } from "@/services/products/feed";
import { FeedView } from "@/components/feed/feed-view";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Ofertas", alternates: { canonical: "/ofertas" } };

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export default async function OffersPage({ searchParams }: Props) {
  const filters = parseFeedParams(await searchParams, { ordem: "recentes" });
  const [page, facets] = await Promise.all([getFeed(filters), getFacets()]);
  return (
    <div className="mx-auto max-w-7xl px-3 pb-14 pt-5 sm:px-6 sm:pt-6">
      <div className="mb-5">
        <h1 className="text-[1.65rem] font-extrabold sm:text-3xl">Ofertas</h1>
        <p className="mt-1 text-sm text-ink-soft">Todas as promoções no ar. Quando uma oferta acaba na loja, ela sai desta lista.</p>
      </div>
      <FeedView basePath="/ofertas" filters={filters} page={page} facets={facets} />
    </div>
  );
}
