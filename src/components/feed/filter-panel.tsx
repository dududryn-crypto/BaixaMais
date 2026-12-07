import Link from "next/link";
import type { FacetCategory, Facets } from "@/services/products/feed";
import type { FeedFilters } from "@/lib/feed/types";
import { cn } from "@/lib/utils/format";

/** Conteúdo do formulário de filtros. Todos os campos viram parâmetros reais da URL. */

function Group({ title, children, defaultOpen = true }: { title: string; children: React.ReactNode; defaultOpen?: boolean }) {
  return (
    <details open={defaultOpen} className="group border-b border-line-soft py-3 first:pt-0">
      <summary className="flex cursor-pointer list-none items-center justify-between text-sm font-bold text-ink [&::-webkit-details-marker]:hidden">
        {title}
        <span className="text-muted transition-transform group-open:rotate-45" aria-hidden>
          +
        </span>
      </summary>
      <div className="mt-2.5">{children}</div>
    </details>
  );
}

function Radio({ name, value, checked, label, count }: { name: string; value: string; checked: boolean; label: string; count?: number }) {
  return (
    <label className="flex cursor-pointer items-center gap-2 rounded-md py-1 text-sm text-ink-soft hover:text-ink">
      <input type="radio" name={name} value={value} defaultChecked={checked} className="size-3.5 accent-brand-600" />
      <span className={cn("min-w-0 flex-1 truncate", checked && "font-semibold text-ink")}>{label}</span>
      {count !== undefined && <span className="tabular text-xs text-muted">{count}</span>}
    </label>
  );
}

function CategoryTree({ categories, selected, lockedCategory }: { categories: FacetCategory[]; selected?: string; lockedCategory?: string }) {
  const visible = categories.filter((c) => c.count > 0 || c.slug === selected || c.children.some((s) => s.slug === selected));
  if (lockedCategory) return null;
  return (
    <Group title="Categoria">
      <Radio name="categoria" value="" checked={!selected} label="Todas" />
      {visible.map((c) => {
        const inBranch = c.slug === selected || c.children.some((s) => s.slug === selected);
        const kids = c.children.filter((s) => s.count > 0 || s.slug === selected);
        return (
          <div key={c.id}>
            <Radio name="categoria" value={c.slug} checked={c.slug === selected} label={c.name} count={c.count} />
            {inBranch && kids.length > 0 && (
              <div className="ml-5 border-l border-line pl-2">
                {kids.map((s) => (
                  <Radio key={s.id} name="categoria" value={s.slug} checked={s.slug === selected} label={s.name} count={s.count} />
                ))}
              </div>
            )}
          </div>
        );
      })}
      {visible.length === 0 && <p className="text-xs text-muted">Sem categorias com ofertas no ar.</p>}
    </Group>
  );
}

export function FilterPanel({ facets, filters, clearHref, lockedCategory }: { facets: Facets; filters: FeedFilters; clearHref: string; lockedCategory?: string }) {
  return (
    <div className="text-sm">
      {filters.q && <input type="hidden" name="q" value={filters.q} />}
      {filters.ordem !== "destaques" && <input type="hidden" name="ordem" value={filters.ordem} />}
      {lockedCategory && filters.categoria && filters.categoria !== lockedCategory && <input type="hidden" name="categoria" value={filters.categoria} />}

      <div className="mb-3 hidden items-center justify-between lg:flex">
        <h2 className="font-display text-base font-extrabold">Filtros</h2>
        <Link href={clearHref} className="text-xs font-semibold text-brand-700 hover:underline">
          Limpar
        </Link>
      </div>

      <Group title="Opções">
        <label className="flex cursor-pointer items-center gap-2 py-1 text-ink-soft">
          <input type="checkbox" name="cupom" value="1" defaultChecked={filters.cupom} className="size-3.5 accent-brand-600" /> Com cupom
        </label>
        <label className="flex cursor-pointer items-center gap-2 py-1 text-ink-soft">
          <input type="checkbox" name="frete" value="1" defaultChecked={filters.frete} className="size-3.5 accent-brand-600" /> Frete grátis
        </label>
        <label className="flex cursor-pointer items-center gap-2 py-1 text-ink-soft" title="Inclui ofertas cujo estoque ou preço ainda está sendo reconferido">
          <input type="checkbox" name="disponibilidade" value="todas" defaultChecked={filters.disponibilidade === "todas"} className="size-3.5 accent-brand-600" /> Incluir em verificação
        </label>
      </Group>

      <CategoryTree categories={facets.categories} selected={filters.categoria} lockedCategory={lockedCategory} />

      <Group title="Preço">
        <div className="flex items-center gap-2">
          <label className="sr-only" htmlFor="f-min">Preço mínimo</label>
          <input id="f-min" name="min" type="text" inputMode="decimal" placeholder="Mín." defaultValue={filters.min ?? ""} className="field h-9 w-full min-w-0 flex-1 rounded-lg px-2.5 text-sm" />
          <span className="text-muted" aria-hidden>–</span>
          <label className="sr-only" htmlFor="f-max">Preço máximo</label>
          <input id="f-max" name="max" type="text" inputMode="decimal" placeholder="Máx." defaultValue={filters.max ?? ""} className="field h-9 w-full min-w-0 flex-1 rounded-lg px-2.5 text-sm" />
          <button type="submit" className="hidden h-9 shrink-0 rounded-lg border border-line px-2.5 text-xs font-semibold hover:border-brand-400 lg:block">
            Aplicar
          </button>
        </div>
      </Group>

      <Group title="Desconto mínimo">
        <Radio name="desconto" value="" checked={!filters.desconto} label="Qualquer" />
        {[10, 20, 30, 50].map((d) => (
          <Radio key={d} name="desconto" value={String(d)} checked={filters.desconto === d} label={`${d}% ou mais`} />
        ))}
      </Group>

      {facets.stores.length > 0 && (
        <Group title="Loja">
          <Radio name="loja" value="" checked={!filters.loja} label="Todas" />
          {facets.stores.map((s) => (
            <Radio key={s.slug} name="loja" value={s.slug} checked={filters.loja === s.slug} label={s.name} count={s.count} />
          ))}
        </Group>
      )}

      {facets.tags.length > 0 && (
        <Group title="Tags" defaultOpen={Boolean(filters.tag)}>
          <div className="flex flex-wrap gap-1.5">
            <label className="cursor-pointer">
              <input type="radio" name="tag" value="" defaultChecked={!filters.tag} className="peer sr-only" />
              <span className="inline-block rounded-full border border-line px-2.5 py-1 text-xs text-ink-soft peer-checked:border-brand-500 peer-checked:bg-brand-50 peer-checked:text-brand-700 peer-focus-visible:outline-2 peer-focus-visible:outline-brand-600">
                Todas
              </span>
            </label>
            {facets.tags.map((t) => (
              <label key={t.slug} className="cursor-pointer">
                <input type="radio" name="tag" value={t.slug} defaultChecked={filters.tag === t.slug} className="peer sr-only" />
                <span className="inline-block rounded-full border border-line px-2.5 py-1 text-xs text-ink-soft peer-checked:border-brand-500 peer-checked:bg-brand-50 peer-checked:text-brand-700 peer-focus-visible:outline-2 peer-focus-visible:outline-brand-600">
                  {t.name}
                </span>
              </label>
            ))}
          </div>
        </Group>
      )}

      <noscript>
        <button type="submit" className="mt-4 h-10 w-full rounded-full bg-brand-500 font-semibold text-white">
          Aplicar filtros
        </button>
      </noscript>
    </div>
  );
}
