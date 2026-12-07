import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/db/prisma";
import { getFacets, getFeed, parseFeedParams } from "@/services/products/feed";
import { FeedView } from "@/components/feed/feed-view";
import { cn } from "@/lib/utils/format";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ slug: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const c = await prisma.category.findFirst({ where: { slug, active: true } });
  if (!c) return { title: "Categoria não encontrada" };
  return { title: `Ofertas de ${c.name}`, description: c.description ?? undefined, alternates: { canonical: `/categorias/${c.slug}` } };
}

export default async function CategoryPage({ params, searchParams }: Props) {
  const { slug } = await params;
  const category = await prisma.category.findFirst({
    where: { slug, active: true },
    select: { name: true, slug: true, description: true, parent: { select: { name: true, slug: true, active: true } } },
  });
  if (!category) notFound();
  const filters = parseFeedParams(await searchParams);
  filters.categoria = slug; // a categoria vem do caminho da URL
  const [page, facets] = await Promise.all([getFeed(filters), getFacets()]);
  const top = category.parent?.active ? category.parent : category;
  const branch = facets.categories.find((c) => c.slug === top.slug);
  const subs = branch?.children ?? [];

  return (
    <div className="mx-auto max-w-7xl px-3 pb-14 pt-5 sm:px-6 sm:pt-6">
      <nav aria-label="Trilha" className="mb-2 text-sm text-muted">
        <Link href="/categorias" className="hover:text-ink">Categorias</Link>
        {category.parent?.active && (
          <>
            <span className="mx-1.5" aria-hidden>/</span>
            <Link href={`/categorias/${category.parent.slug}`} className="hover:text-ink">{category.parent.name}</Link>
          </>
        )}
      </nav>
      <h1 className="text-[1.65rem] font-extrabold sm:text-3xl">{category.name}</h1>
      {category.description && <p className="mt-1 max-w-2xl text-sm text-ink-soft">{category.description}</p>}

      {subs.length > 0 && (
        <nav aria-label={`Subcategorias de ${top.name}`} className="-mx-3 mt-4 overflow-x-auto px-3 [scrollbar-width:none] sm:mx-0 sm:px-0">
          <ul className="flex gap-1.5 sm:flex-wrap">
            <li>
              <Link
                href={`/categorias/${top.slug}`}
                aria-current={top.slug === slug ? "page" : undefined}
                className={cn("inline-flex h-8 items-center whitespace-nowrap rounded-full px-3 text-sm", top.slug === slug ? "bg-ink text-white" : "border border-line bg-white text-ink-soft hover:border-brand-400")}
              >
                Tudo em {top.name}
              </Link>
            </li>
            {subs.map((s) => (
              <li key={s.id}>
                <Link
                  href={`/categorias/${s.slug}`}
                  aria-current={s.slug === slug ? "page" : undefined}
                  className={cn("inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded-full px-3 text-sm", s.slug === slug ? "bg-ink text-white" : "border border-line bg-white text-ink-soft hover:border-brand-400")}
                >
                  {s.name} <span className={cn("tabular text-xs", s.slug === slug ? "text-white/70" : "text-muted")}>{s.count}</span>
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      )}

      <div className="mt-6">
        <FeedView
          basePath={`/categorias/${slug}`}
          filters={filters}
          page={page}
          facets={facets}
          lockedCategory={slug}
          emptyHint={`Novas promoções de ${category.name} aparecem aqui assim que forem publicadas.`}
        />
      </div>
    </div>
  );
}
