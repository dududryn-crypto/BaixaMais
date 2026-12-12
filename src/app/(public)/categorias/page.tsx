import type { Metadata } from "next";
import Link from "next/link";
import { getFacets } from "@/services/products/feed";
import { EmptyState } from "@/components/ui/primitives";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Categorias", alternates: { canonical: "/categorias" } };

export default async function CategoriesPage() {
  const { categories, stores } = await getFacets();
  return (
    <div className="mx-auto max-w-7xl px-3 pb-14 pt-5 sm:px-6 sm:pt-6">
      <h1 className="text-[1.65rem] font-extrabold sm:text-3xl">Categorias</h1>
      <p className="mt-1 text-sm text-ink-soft">Números entre parênteses: ofertas no ar agora.</p>
      {categories.length === 0 ? (
        <div className="mt-6">
          <EmptyState title="Nenhuma categoria cadastrada" />
        </div>
      ) : (
        <ul className="mt-6 columns-1 gap-3 sm:columns-2 lg:columns-3">
          {categories.map((c) => (
            <li key={c.id} className="mb-3 break-inside-avoid rounded-xl border border-line bg-surface p-4">
              <Link href={`/categorias/${c.slug}`} className="flex items-baseline justify-between gap-3 hover:text-brand-700">
                <span className="font-display text-lg font-bold">{c.name}</span>
                <span className="tabular text-sm text-muted">({c.count})</span>
              </Link>
              {c.children.length > 0 && (
                <ul className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1">
                  {c.children.map((s) => (
                    <li key={s.id}>
                      <Link href={`/categorias/${s.slug}`} className="flex justify-between gap-2 text-sm text-ink-soft hover:text-brand-700">
                        <span className="truncate">{s.name}</span>
                        <span className="tabular text-xs text-muted">{s.count}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </li>
          ))}
        </ul>
      )}
      {stores.length > 0 && (
        <section className="mt-10" aria-labelledby="lojas-titulo">
          <h2 id="lojas-titulo" className="mb-3 text-lg font-extrabold">Lojas</h2>
          <ul className="flex flex-wrap gap-1.5">
            {stores.map((s) => (
              <li key={s.slug}>
                <Link href={`/ofertas?loja=${s.slug}`} className="inline-flex h-9 items-center gap-1.5 rounded-full border border-line bg-white px-3.5 text-sm text-ink-soft hover:border-brand-400 hover:text-ink">
                  {s.name} <span className="tabular text-xs text-muted">{s.count}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
