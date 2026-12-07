import type { Metadata } from "next";
import { getFacets, getFeed, parseFeedParams } from "@/services/products/feed";
import { FeedView } from "@/components/feed/feed-view";
import { SearchBox } from "@/components/layout/search-box";

export const dynamic = "force-dynamic";

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const f = parseFeedParams(await searchParams);
  return { title: f.q ? `Busca: ${f.q}` : f.tag ? `Tag: ${f.tag}` : "Buscar ofertas", robots: { index: false, follow: true } };
}

export default async function SearchPage({ searchParams }: Props) {
  const filters = parseFeedParams(await searchParams, { ordem: "destaques" });
  const [page, facets] = await Promise.all([getFeed(filters), getFacets()]);
  const tagName = filters.tag ? facets.tags.find((t) => t.slug === filters.tag)?.name ?? filters.tag : null;
  return (
    <div className="mx-auto max-w-7xl px-3 pb-14 pt-5 sm:px-6 sm:pt-6">
      <div className="mb-5 flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
        <h1 className="text-[1.65rem] font-extrabold sm:text-3xl">
          {filters.q ? <>Resultados para “{filters.q}”</> : tagName ? <>#{tagName}</> : "Buscar ofertas"}
        </h1>
        <div className="w-full md:hidden">
          <SearchBox defaultValue={filters.q ?? ""} />
        </div>
      </div>
      <FeedView
        basePath="/busca"
        filters={filters}
        page={page}
        facets={facets}
        emptyHint="Tente um termo mais curto, o nome da marca ou remova algum filtro."
      />
    </div>
  );
}
