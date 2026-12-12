import Link from "next/link";
import type { DealStatus, Prisma } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";
import { PageHeader, StatusBadge, AvailabilityBadge, Flash } from "@/components/admin/ui";
import { ButtonLink, EmptyState } from "@/components/ui/primitives";
import { DemoBadge } from "@/components/products/deal-card";
import { formatBRL } from "@/lib/utils/money";
import { formatDate, formatNumber, formatPercent, cn } from "@/lib/utils/format";
import { ctr } from "@/services/analytics/reports";
import { sanitizeText } from "@/lib/security/sanitize";
import { dealStatusAction } from "../actions";

export const metadata = { title: "Ofertas" };

const STATUS_FILTERS: Array<{ value: DealStatus | "all"; label: string }> = [
  { value: "all", label: "Todas" },
  { value: "DRAFT", label: "Rascunhos" },
  { value: "PUBLISHED", label: "Publicadas" },
  { value: "SCHEDULED", label: "Agendadas" },
  { value: "PAUSED", label: "Pausadas" },
  { value: "UNPUBLISHED", label: "Despublicadas" },
];

const AVAIL_FILTERS: Array<{ value: string; label: string; where?: Prisma.DealWhereInput }> = [
  { value: "todas", label: "Todas" },
  { value: "no-ar", label: "Ativas", where: { availability: { in: ["ACTIVE", "PRICE_CHANGED"] } } },
  { value: "verificando", label: "A conferir", where: { availability: { in: ["CHECK_PENDING", "UNKNOWN"] } } },
  { value: "indisponiveis", label: "Indisponíveis", where: { availability: { in: ["OUT_OF_STOCK", "PAUSED", "UNAVAILABLE"] } } },
  { value: "encerradas", label: "Encerradas", where: { availability: "EXPIRED" } },
  { value: "erro", label: "Erro", where: { availability: "ERROR" } },
];

type Props = { searchParams: Promise<{ status?: string; loja?: string; q?: string; ordem?: string; pagina?: string; ok?: string; erro?: string; detail?: string }> };

export default async function AdminDealsPage({ searchParams }: Props) {
  const sp = await searchParams;
  const status = STATUS_FILTERS.find((s) => s.value === sp.status)?.value ?? "all";
  const loja = AVAIL_FILTERS.find((a) => a.value === sp.loja) ?? AVAIL_FILTERS[0]!;
  const q = sanitizeText(sp.q ?? "", 100);
  const sort = sp.ordem === "desempenho" ? "desempenho" : sp.ordem === "antigas" ? "antigas" : "recentes";
  const page = Math.max(1, Math.min(500, Number(sp.pagina) || 1));
  const take = 30;

  const where: Prisma.DealWhereInput = {
    ...(status !== "all" ? { status } : {}),
    ...(loja.where ?? {}),
    ...(q ? { OR: [{ title: { contains: q, mode: "insensitive" } }, { product: { externalProductId: { contains: q, mode: "insensitive" } } }] } : {}),
  };
  const orderBy: Prisma.DealOrderByWithRelationInput[] =
    sort === "desempenho" ? [{ clickCount: "desc" }, { viewCount: "desc" }] : [{ createdAt: sort === "antigas" ? "asc" : "desc" }];
  const [deals, total] = await Promise.all([
    prisma.deal.findMany({
      where,
      orderBy,
      take,
      skip: (page - 1) * take,
      select: {
        id: true, title: true, status: true, availability: true, featured: true, isDemo: true, promotionalPrice: true,
        discountPercentage: true, viewCount: true, clickCount: true, publishedAt: true, createdAt: true, affiliateLink: true,
        endedReason: true,
        product: { select: { imageUrl: true } },
      },
    }),
    prisma.deal.count({ where }),
  ]);
  const qs = (o: Record<string, string>) => {
    const p = new URLSearchParams({ ...(status !== "all" ? { status } : {}), ...(loja.value !== "todas" ? { loja: loja.value } : {}), ...(q ? { q } : {}), ...(sort !== "recentes" ? { ordem: sort } : {}), ...o });
    return `/admin/ofertas?${p.toString()}`;
  };
  const returnTo = qs({ ...(page > 1 ? { pagina: String(page) } : {}) });

  return (
    <>
      <Flash ok={sp.ok} erro={sp.erro} detail={sp.detail} />
      <PageHeader
        title="Ofertas"
        description={`${formatNumber(total)} no filtro atual.`}
        actions={
          <ButtonLink href="/admin/ofertas/nova">Cadastrar oferta</ButtonLink>
        }
      />
      <div className="mb-5 flex flex-wrap items-center gap-3">
        <nav aria-label="Filtrar por status" className="flex flex-wrap gap-1 rounded-xl border border-line bg-white p-1 text-sm">
          {STATUS_FILTERS.map((s) => (
            <Link key={s.value} href={qs({ status: s.value === "all" ? "" : s.value })} className={cn("rounded-lg px-3 py-1.5 font-medium", status === s.value ? "bg-ink text-white" : "text-ink-soft hover:bg-paper")}>
              {s.label}
            </Link>
          ))}
        </nav>
        <nav aria-label="Filtrar por situação na loja" className="flex flex-wrap gap-1 rounded-xl border border-line bg-white p-1 text-sm">
          {AVAIL_FILTERS.map((a) => (
            <Link key={a.value} href={qs({ loja: a.value === "todas" ? "" : a.value })} className={cn("rounded-lg px-3 py-1.5 font-medium", loja.value === a.value ? "bg-brand-500 text-white" : "text-ink-soft hover:bg-paper")}>
              {a.label}
            </Link>
          ))}
        </nav>
        <form className="flex flex-1 gap-2" action="/admin/ofertas">
          {loja.value !== "todas" && <input type="hidden" name="loja" value={loja.value} />}
          {status !== "all" && <input type="hidden" name="status" value={status} />}
          <label htmlFor="q" className="sr-only">Buscar</label>
          <input id="q" name="q" defaultValue={q} placeholder="Buscar por título ou ID (MLB...)" className="field h-10 max-w-sm" />
          <select name="ordem" defaultValue={sort} aria-label="Ordenar" className="field h-10 w-auto">
            <option value="recentes">Mais recentes</option>
            <option value="antigas">Mais antigas</option>
            <option value="desempenho">Melhor desempenho</option>
          </select>
          <button className="rounded-lg border border-line bg-white px-4 text-sm font-semibold">Filtrar</button>
        </form>
      </div>

      {deals.length === 0 ? (
        <EmptyState title="Nenhuma oferta encontrada" action={<ButtonLink href="/admin/ofertas/nova">Cadastrar oferta</ButtonLink>}>
          Ajuste os filtros ou cadastre uma oferta.
        </EmptyState>
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-line bg-white">
          <table className="w-full min-w-[900px] text-sm">
            <thead className="border-b border-line bg-slate-50 text-left text-xs text-muted">
              <tr>
                <th className="px-4 py-3 font-medium">Oferta</th>
                <th className="px-3 py-3 font-medium">Status</th>
                <th className="px-3 py-3 font-medium">Situação</th>
                <th className="px-3 py-3 text-right font-medium">Preço</th>
                <th className="px-3 py-3 text-right font-medium">Views</th>
                <th className="px-3 py-3 text-right font-medium">Cliques</th>
                <th className="px-3 py-3 text-right font-medium">CTR</th>
                <th className="px-3 py-3 font-medium">Ações rápidas</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {deals.map((d) => (
                <tr key={d.id} className="hover:bg-paper/60">
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-3">
                      <img src={d.product.imageUrl || "/images/placeholder.svg"} alt="" className="size-11 shrink-0 rounded-lg border border-line bg-white object-contain p-1" referrerPolicy="no-referrer" />
                      <div className="min-w-0">
                        <Link href={`/admin/ofertas/${d.id}`} className="line-clamp-1 font-semibold hover:text-brand-700">{d.title}</Link>
                        <p className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-muted">
                          Criada em {formatDate(d.createdAt)}
                          {d.featured && <span className="font-semibold text-brand-700">Destaque</span>}
                          {!d.affiliateLink && !d.isDemo && <span className="font-semibold text-bad">Sem link afiliado</span>}
                          {d.isDemo && <DemoBadge />}
                          {d.endedReason && <span className="text-bad">Encerrada: {d.endedReason}</span>}
                        </p>
                      </div>
                    </div>
                  </td>
                  <td className="px-3 py-3"><StatusBadge status={d.status} /></td>
                  <td className="px-3 py-3"><AvailabilityBadge value={d.availability} /></td>
                  <td className="tabular px-3 py-3 text-right font-semibold">{formatBRL(d.promotionalPrice.toString())}</td>
                  <td className="tabular px-3 py-3 text-right">{formatNumber(d.viewCount)}</td>
                  <td className="tabular px-3 py-3 text-right">{formatNumber(d.clickCount)}</td>
                  <td className="tabular px-3 py-3 text-right">{formatPercent(ctr(d.clickCount, d.viewCount), 1)}</td>
                  <td className="px-3 py-3">
                    <form action={dealStatusAction} className="flex gap-1">
                      <input type="hidden" name="id" value={d.id} />
                      <input type="hidden" name="returnTo" value={returnTo} />
                      {d.status === "PUBLISHED" || d.status === "SCHEDULED" ? (
                        <button name="action" value="pause" className="rounded-md border border-line px-2 py-1 text-xs font-semibold hover:bg-slate-50">Pausar</button>
                      ) : (
                        <button name="action" value={d.status === "PAUSED" ? "resume" : "publish"} className="rounded-md border border-line px-2 py-1 text-xs font-semibold hover:bg-slate-50">Publicar</button>
                      )}
                      <button name="action" value={d.featured ? "unfeature" : "feature"} className="rounded-md border border-line px-2 py-1 text-xs font-semibold hover:bg-slate-50">
                        {d.featured ? "Tirar destaque" : "Destacar"}
                      </button>
                    </form>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {total > take && (
        <nav className="mt-6 flex items-center justify-center gap-3 text-sm" aria-label="Paginação">
          {page > 1 && <Link className="rounded-lg border border-line bg-white px-3 py-1.5" href={qs({ pagina: String(page - 1) })}>Anterior</Link>}
          <span className="text-muted">Página {page} de {Math.ceil(total / take)}</span>
          {page * take < total && <Link className="rounded-lg border border-line bg-white px-3 py-1.5" href={qs({ pagina: String(page + 1) })}>Próxima</Link>}
        </nav>
      )}
    </>
  );
}
