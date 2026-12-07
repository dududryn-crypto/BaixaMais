import Link from "next/link";
import { X } from "lucide-react";
import { FEED_SORTS, filtersToQuery, formatPrice, type FeedFilters, type FeedPage } from "@/lib/feed/types";
import type { Facets } from "@/services/products/feed";
import { cn } from "@/lib/utils/format";
import { OfferCard } from "./offer-card";
import { FilterOpenButton, FilterShell } from "./filter-shell";
import { FilterPanel } from "./filter-panel";
import { LoadMore } from "./load-more";
import { activeBanners } from "@/services/banners/banners";
import { SidebarBanners } from "@/components/banners/banner-blocks";

/**
 * Feed de ofertas (início, /ofertas, /busca e categorias): abas de ordenação,
 * filtros reais, chips de filtros ativos, grade compacta e "Carregar mais".
 */
export async function FeedView({
  basePath,
  filters,
  page,
  facets,
  lockedCategory,
  emptyHint,
}: {
  basePath: string;
  filters: FeedFilters;
  page: FeedPage;
  facets: Facets;
  /** Em /categorias/[slug], a categoria vem da URL e não aparece como filtro removível */
  lockedCategory?: string;
  emptyHint?: string;
}) {
  const base = { ...filters, pagina: 1 };
  if (lockedCategory && base.categoria === lockedCategory) base.categoria = undefined;
  const href = (o: Partial<Record<keyof FeedFilters, string | number | boolean | undefined>> = {}) => {
    const qs = filtersToQuery(base, o);
    return qs ? `${basePath}?${qs}` : basePath;
  };

  const catName = (slug?: string) => {
    for (const c of facets.categories) {
      if (c.slug === slug) return c.name;
      const s = c.children.find((x) => x.slug === slug);
      if (s) return s.name;
    }
    return slug;
  };
  const chips: Array<{ label: string; href: string }> = [];
  if (filters.q) chips.push({ label: `“${filters.q}”`, href: href({ q: undefined }) });
  if (base.categoria) chips.push({ label: catName(base.categoria) ?? "", href: href({ categoria: undefined }) });
  if (filters.loja) chips.push({ label: facets.stores.find((s) => s.slug === filters.loja)?.name ?? filters.loja, href: href({ loja: undefined }) });
  if (filters.tag) chips.push({ label: `#${facets.tags.find((t) => t.slug === filters.tag)?.name ?? filters.tag}`, href: href({ tag: undefined }) });
  if (filters.min || filters.max)
    chips.push({ label: filters.min && filters.max ? `${formatPrice(filters.min)} a ${formatPrice(filters.max)}` : filters.min ? `A partir de ${formatPrice(filters.min)}` : `Até ${formatPrice(filters.max!)}`, href: href({ min: undefined, max: undefined }) });
  if (filters.desconto) chips.push({ label: `${filters.desconto}%+ de desconto`, href: href({ desconto: undefined }) });
  if (filters.cupom) chips.push({ label: "Com cupom", href: href({ cupom: undefined }) });
  if (filters.frete) chips.push({ label: "Frete grátis", href: href({ frete: undefined }) });
  if (filters.disponibilidade === "todas") chips.push({ label: "Incluindo em verificação", href: href({ disponibilidade: undefined }) });
  const clearHref = filters.q ? `${basePath}?q=${encodeURIComponent(filters.q)}` : basePath;
  const queryForApi = filtersToQuery({ ...filters, categoria: filters.categoria ?? lockedCategory, pagina: 1 });
  const nextHref = href({ pagina: page.page + 1 });
  const sidebar = await activeBanners("FEED_SIDEBAR", 2);

  return (
    <div className="lg:grid lg:grid-cols-[15rem_minmax(0,1fr)] lg:gap-8">
      <aside className="min-w-0 lg:self-start">
        <FilterShell action={basePath}>
          <FilterPanel facets={facets} filters={filters} clearHref={clearHref} lockedCategory={lockedCategory} />
        </FilterShell>
        <SidebarBanners banners={sidebar} />
      </aside>

      <section aria-label="Ofertas" className="min-w-0">
        <div className="flex items-center gap-2">
          <nav aria-label="Ordenar ofertas" className="-mx-1 flex min-w-0 flex-1 gap-1 overflow-x-auto px-1 [scrollbar-width:none]">
            {FEED_SORTS.map((s) => {
              const on = filters.ordem === s.value;
              return (
                <Link
                  key={s.value}
                  href={href({ ordem: s.value })}
                  title={s.hint}
                  aria-current={on ? "page" : undefined}
                  className={cn(
                    "inline-flex h-9 shrink-0 items-center rounded-full px-3.5 text-sm font-semibold transition-colors",
                    on ? "bg-ink text-white" : "text-ink-soft hover:bg-slate-100 hover:text-ink",
                  )}
                >
                  {s.label}
                </Link>
              );
            })}
          </nav>
          <FilterOpenButton activeCount={chips.filter((c) => !c.label.startsWith("“")).length} />
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-2 text-sm">
          <p className="tabular text-muted" aria-live="polite">
            {page.total === 1 ? "1 oferta" : `${page.total.toLocaleString("pt-BR")} ofertas`}
          </p>
          {chips.map((c) => (
            <Link key={c.label} href={c.href} className="inline-flex h-7 items-center gap-1 rounded-full bg-brand-50 pl-2.5 pr-1.5 text-xs font-semibold text-brand-700 hover:bg-brand-100" aria-label={`Remover filtro ${c.label}`}>
              {c.label}
              <X className="size-3.5" aria-hidden />
            </Link>
          ))}
          {chips.length > 1 && (
            <Link href={clearHref} className="text-xs font-semibold text-muted underline-offset-2 hover:text-ink hover:underline">
              Limpar tudo
            </Link>
          )}
        </div>

        {page.items.length === 0 ? (
          <div className="mt-6 rounded-xl border border-dashed border-line bg-white px-6 py-14 text-center">
            <p className="font-display text-lg font-extrabold">Nenhuma oferta encontrada</p>
            <p className="mx-auto mt-1 max-w-md text-sm text-muted">
              {emptyHint ?? (chips.length > 0 ? "Remova algum filtro ou tente outro termo." : "Assim que uma oferta for publicada, ela aparece aqui.")}
            </p>
            {chips.length > 0 && (
              <Link href={clearHref} className="mt-4 inline-flex h-10 items-center rounded-full bg-ink px-5 text-sm font-semibold text-white hover:bg-ink-soft">
                Limpar filtros
              </Link>
            )}
          </div>
        ) : (
          <div className="mt-4 grid grid-cols-2 gap-2.5 sm:gap-3 md:grid-cols-3 xl:grid-cols-4">
            {page.items.map((d) => (
              <OfferCard key={d.id} deal={d} />
            ))}
            {page.hasMore && (
              <LoadMore key={queryForApi + page.page} query={queryForApi} nextPage={page.page + 1} nextHref={nextHref} remaining={page.total - page.page * page.pageSize} />
            )}
          </div>
        )}
      </section>
    </div>
  );
}
