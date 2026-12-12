import Link from "next/link";
import { DealGrid } from "./deal-card";
import { EmptyState } from "@/components/ui/primitives";
import type { DealSort, PublicDeal } from "@/services/products/deals";
import { cn } from "@/lib/utils/format";

const SORTS: Array<{ value: DealSort; label: string; param: string }> = [
  { value: "recent", label: "Mais recentes", param: "recentes" },
  { value: "discount", label: "Maior desconto", param: "desconto" },
  { value: "popular", label: "Mais acessadas", param: "populares" },
];

export function sortFromParam(p: string | undefined): DealSort {
  return SORTS.find((s) => s.param === p)?.value ?? "recent";
}

export function pageFromParam(p: string | undefined): number {
  const n = Number(p);
  return Number.isInteger(n) && n >= 1 && n <= 500 ? n : 1;
}

export function DealListing({
  basePath,
  deals,
  total,
  page,
  pageSize,
  sort,
  extraParams = {},
  emptyTitle,
  emptyText,
}: {
  basePath: string;
  deals: PublicDeal[];
  total: number;
  page: number;
  pageSize: number;
  sort: DealSort;
  extraParams?: Record<string, string>;
  emptyTitle: string;
  emptyText: string;
}) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const href = (overrides: Record<string, string | number>) => {
    const sp = new URLSearchParams({ ...extraParams });
    const sortParam = SORTS.find((s) => s.value === sort)!.param;
    if (sortParam !== "recentes") sp.set("ordem", sortParam);
    for (const [k, v] of Object.entries(overrides)) sp.set(k, String(v));
    if (sp.get("pagina") === "1") sp.delete("pagina");
    if (sp.get("ordem") === "recentes") sp.delete("ordem");
    const qs = sp.toString();
    return qs ? `${basePath}?${qs}` : basePath;
  };

  return (
    <div>
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted">
          {total} {total === 1 ? "oferta ativa" : "ofertas ativas"}
        </p>
        <nav aria-label="Ordenar" className="flex gap-1 rounded-xl border border-line bg-surface p-1 text-sm">
          {SORTS.map((s) => (
            <Link
              key={s.value}
              href={href({ ordem: s.param, pagina: 1 })}
              aria-current={s.value === sort ? "true" : undefined}
              className={cn("rounded-lg px-3 py-1.5 font-semibold", s.value === sort ? "bg-ink text-white" : "text-ink-soft hover:bg-paper")}
            >
              {s.label}
            </Link>
          ))}
        </nav>
      </div>
      {deals.length === 0 ? (
        <EmptyState title={emptyTitle}>{emptyText}</EmptyState>
      ) : (
        <DealGrid deals={deals} />
      )}
      {pages > 1 && (
        <nav aria-label="Paginação" className="mt-10 flex items-center justify-center gap-3 text-sm">
          {page > 1 && (
            <Link href={href({ pagina: page - 1 })} className="rounded-lg border border-line bg-surface px-4 py-2 font-semibold hover:border-ink/30">
              Anterior
            </Link>
          )}
          <span className="text-muted">
            Página {page} de {pages}
          </span>
          {page < pages && (
            <Link href={href({ pagina: page + 1 })} className="rounded-lg border border-line bg-surface px-4 py-2 font-semibold hover:border-ink/30">
              Próxima
            </Link>
          )}
        </nav>
      )}
    </div>
  );
}
