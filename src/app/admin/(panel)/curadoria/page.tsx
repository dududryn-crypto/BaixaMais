import Link from "next/link";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";
import { requireAdmin } from "@/lib/auth/session";
import { getSettings } from "@/services/settings/settings";
import { liveDealWhere } from "@/services/products/deals";
import { OFFER_STATE_LABEL, offerState } from "@/services/curation/rules";
import { readMeta } from "@/services/curation/curate";
import { Flash, PageHeader, Panel, Stat } from "@/components/admin/ui";
import { Badge, EmptyState } from "@/components/ui/primitives";
import { SubmitButton } from "@/components/ui/submit-button";
import { formatBRL } from "@/lib/utils/money";
import { cn, formatDateTime } from "@/lib/utils/format";
import { curateDealAction, reactivateDealAction, reprocessInboundAction, setCurationAction, suspendDealAction } from "../actions";

export const metadata = { title: "Curadoria" };

type Filter = { key: string; label: string; where: () => Prisma.DealWhereInput };
const PUBLISHED: Prisma.DealWhereInput = { status: { in: ["PUBLISHED", "SCHEDULED"] }, isDemo: false };

const FILTERS: Filter[] = [
  { key: "revisao", label: "Em revisão", where: () => ({ curationStatus: "REVIEW" }) },
  { key: "ativas", label: "Ativas", where: () => ({ AND: [liveDealWhere(), { isDemo: false }] }) },
  { key: "suspensas", label: "Suspensas", where: () => ({ curationStatus: "SUSPENDED" }) },
  { key: "recusadas", label: "Recusadas", where: () => ({ curationStatus: "REJECTED" }) },
  { key: "expiradas", label: "Expiradas/esgotadas", where: () => ({ ...PUBLISHED, availability: { in: ["EXPIRED", "OUT_OF_STOCK", "PAUSED"] } }) },
  { key: "invalidas", label: "Inválidas", where: () => ({ ...PUBLISHED, availability: { in: ["UNAVAILABLE", "ERROR"] } }) },
  { key: "cupom", label: "Com cupom", where: () => ({ ...PUBLISHED, couponCode: { not: null } }) },
  { key: "sem-afiliado", label: "Sem link de afiliado", where: () => ({ affiliateLink: null, status: { not: "UNPUBLISHED" } }) },
];

const STATE_TONE = { active: "good", paused: "neutral", expired: "neutral", sold_out: "warn", invalid: "bad", pending_review: "warn", rejected: "bad", suspended: "bad", archived: "neutral", draft: "neutral" } as const;

type Props = { searchParams: Promise<{ f?: string; ok?: string; erro?: string; detail?: string }> };

export default async function CurationPage({ searchParams }: Props) {
  await requireAdmin();
  const sp = await searchParams;
  const s = await getSettings();
  const filter = FILTERS.find((f) => f.key === sp.f) ?? FILTERS[0]!;
  const since = new Date(Date.now() - 30 * 86_400_000);

  const [counts, deals, aiRows, reviewRows, history, inbound] = await Promise.all([
    Promise.all(FILTERS.map((f) => prisma.deal.count({ where: f.where() }))),
    prisma.deal.findMany({
      where: filter.where(),
      orderBy: [{ updatedAt: "desc" }],
      take: 40,
      select: {
        id: true, title: true, slug: true, status: true, availability: true, curationStatus: true, curationScore: true, curationReasons: true,
        suspendedReason: true, suspendedBy: true, priceConfirmedAt: true, promotionalPrice: true, affiliateLink: true, couponCode: true, origin: true,
      },
    }),
    prisma.curationReview.groupBy({ by: ["aiVerdict"], where: { createdAt: { gte: since }, aiVerdict: { not: null } }, _count: { _all: true } }),
    prisma.curationReview.findMany({ where: { createdAt: { gte: since }, decision: { in: ["REJECTED", "REVIEW"] } }, select: { reasons: true }, take: 500 }),
    prisma.dealStatusHistory.findMany({ orderBy: { createdAt: "desc" }, take: 15, include: { deal: { select: { id: true, title: true } } } }),
    prisma.inboundMessage.findMany({ orderBy: { receivedAt: "desc" }, take: 10 }),
  ]);

  const aiTotal = aiRows.reduce((n, r) => n + r._count._all, 0);
  const aiApproved = aiRows.find((r) => r.aiVerdict === "approve")?._count._all ?? 0;
  const reasonCount = new Map<string, number>();
  for (const r of reviewRows) for (const reason of r.reasons) reasonCount.set(reason.replace(/\(.*?\)/g, "").replace(/\d+/g, "N").slice(0, 120), (reasonCount.get(reason.replace(/\(.*?\)/g, "").replace(/\d+/g, "N").slice(0, 120)) ?? 0) + 1);
  const topReasons = [...reasonCount.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6);

  return (
    <>
      <PageHeader
        title="Curadoria"
        description="Ofertas analisadas por regras (pontuação de qualidade 0–100) com a IA como apoio. Nada é apagado: ofertas inválidas saem do site e o histórico fica."
        actions={<Link href="/admin/curadoria/regras" className="text-sm font-semibold text-brand-700 hover:underline">Regras</Link>}
      />
      <Flash ok={sp.ok} erro={sp.erro} detail={sp.detail} />

      <div className="mb-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <Stat label="Em revisão" value={counts[0]} />
        <Stat label="Aprovação pela IA (30 d)" value={aiTotal ? `${Math.round((aiApproved / aiTotal) * 100)}%` : "—"} hint={aiTotal ? `${aiApproved} de ${aiTotal} análises` : s["curation.useAi"] ? "Nenhuma análise ainda" : "IA desligada na curadoria"} />
        <Stat label="Suspensas" value={counts[2]} hint="Fora do site até você reativar" />
      </div>

      <nav aria-label="Filtros" className="mb-4 flex flex-wrap gap-1 rounded-xl border border-line bg-white p-1 text-sm">
        {FILTERS.map((f, i) => (
          <Link key={f.key} href={`/admin/curadoria?f=${f.key}`} className={cn("rounded-lg px-3 py-1.5 font-medium", f.key === filter.key ? "bg-ink text-white" : "text-ink-soft hover:bg-paper")}>
            {f.label} <span className="tabular opacity-70">{counts[i]}</span>
          </Link>
        ))}
      </nav>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="space-y-3">
          {deals.length === 0 ? (
            <EmptyState title="Nenhuma oferta neste filtro" />
          ) : (
            deals.map((d) => {
              const state = offerState(d);
              const reasons = d.suspendedReason ? [d.suspendedReason] : readMeta(d.curationReasons).reasons;
              return (
                <article key={d.id} className="rounded-xl border border-line bg-white p-4">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <Link href={`/admin/ofertas/${d.id}`} className="font-semibold hover:text-brand-700">{d.title}</Link>
                      <p className="tabular text-xs text-muted">
                        {formatBRL(d.promotionalPrice.toString())} · origem: {d.origin ?? "—"} · conferida: {d.priceConfirmedAt ? formatDateTime(d.priceConfirmedAt) : "nunca"}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      {d.curationScore !== null && <Badge tone={d.curationScore >= s["curation.approveMin"] ? "good" : d.curationScore < s["curation.rejectBelow"] ? "bad" : "warn"}>{d.curationScore}/100</Badge>}
                      <Badge tone={STATE_TONE[state]}>{OFFER_STATE_LABEL[state]}</Badge>
                    </div>
                  </div>
                  {reasons.length > 0 && <p className="mt-2 text-sm text-ink-soft">{reasons.join(" ")}{d.suspendedBy === "system" ? " (automático)" : ""}</p>}
                  <div className="mt-3 flex flex-wrap gap-2 border-t border-line-soft pt-3">
                    <form action={curateDealAction}><input type="hidden" name="dealId" value={d.id} /><input type="hidden" name="ai" value="1" /><input type="hidden" name="returnTo" value="curadoria" /><SubmitButton size="sm" variant="secondary" pendingText="Analisando...">Analisar com IA</SubmitButton></form>
                    {d.curationStatus !== "APPROVED" && <form action={setCurationAction}><input type="hidden" name="dealId" value={d.id} /><input type="hidden" name="decision" value="APPROVED" /><input type="hidden" name="returnTo" value="curadoria" /><SubmitButton size="sm" pendingText="...">Aprovar</SubmitButton></form>}
                    {d.curationStatus !== "REJECTED" && <form action={setCurationAction}><input type="hidden" name="dealId" value={d.id} /><input type="hidden" name="decision" value="REJECTED" /><input type="hidden" name="returnTo" value="curadoria" /><SubmitButton size="sm" variant="ghost" pendingText="...">Recusar</SubmitButton></form>}
                    {d.curationStatus === "SUSPENDED" ? (
                      <form action={reactivateDealAction}><input type="hidden" name="dealId" value={d.id} /><input type="hidden" name="returnTo" value="curadoria" /><SubmitButton size="sm" pendingText="Reativando...">Reativar</SubmitButton></form>
                    ) : (
                      <form action={suspendDealAction} className="flex gap-1"><input type="hidden" name="dealId" value={d.id} /><input type="hidden" name="returnTo" value="curadoria" /><label className="sr-only" htmlFor={`r-${d.id}`}>Motivo</label><input id={`r-${d.id}`} name="reason" maxLength={300} placeholder="Motivo da suspensão" className="field h-8 w-44 text-xs" /><SubmitButton size="sm" variant="danger" pendingText="...">Suspender</SubmitButton></form>
                    )}
                    <Link href={`/admin/ofertas/${d.id}`} className="ml-auto self-center text-xs font-semibold text-brand-700 hover:underline">Editar e ver histórico</Link>
                  </div>
                </article>
              );
            })
          )}
        </div>

        <div className="space-y-6">
          <Panel title="Motivos mais comuns (30 d)">
            {topReasons.length === 0 ? <p className="text-sm text-muted">Nenhuma recusa ou revisão.</p> : (
              <ul className="space-y-2 text-sm">{topReasons.map(([r, n]) => <li key={r} className="flex justify-between gap-3"><span className="text-ink-soft">{r}</span><span className="tabular font-semibold">{n}</span></li>)}</ul>
            )}
          </Panel>
          <Panel title="WhatsApp — mensagens recebidas">
            {!s["whatsapp.enabled"] && <p className="mb-2 text-xs text-muted">Recebimento desligado. Ative em Regras.</p>}
            {inbound.length === 0 ? <p className="text-sm text-muted">Nenhuma mensagem.</p> : (
              <ul className="space-y-3 text-sm">
                {inbound.map((m) => {
                  const items = ((m.result as { items?: Array<{ store: string | null; outcome: string; message: string; dealId?: string | null }> } | null)?.items ?? []);
                  return (
                    <li key={m.id} className="border-b border-line-soft pb-3 last:border-0">
                      <div className="flex items-center justify-between gap-2">
                        <span className="tabular text-xs text-muted">{formatDateTime(m.receivedAt)} · {m.senderName ?? m.sender}</span>
                        <Badge tone={m.status === "DONE" ? "good" : m.status === "FAILED" ? "bad" : m.status === "IGNORED" ? "neutral" : "warn"}>{m.status}</Badge>
                      </div>
                      {items.length ? (
                        <ul className="mt-1 space-y-0.5 text-xs">{items.map((it, i) => <li key={i}>{it.store ?? "link"}: {it.dealId ? <Link href={`/admin/ofertas/${it.dealId}`} className="text-brand-700 hover:underline">{it.message}</Link> : it.message}</li>)}</ul>
                      ) : (
                        <p className="mt-1 truncate text-xs text-muted">{m.urls.join(" ") || m.errorMessage}</p>
                      )}
                      {(m.status === "FAILED" || m.status === "DONE") && m.urls.length > 0 && (
                        <form action={reprocessInboundAction} className="mt-1"><input type="hidden" name="id" value={m.id} /><SubmitButton size="sm" variant="ghost" pendingText="...">Reprocessar</SubmitButton></form>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </Panel>
          <Panel title="Últimas alterações">
            <ul className="space-y-2 text-xs">
              {history.map((h) => (
                <li key={h.id}>
                  <span className="tabular text-muted">{formatDateTime(h.createdAt)}</span> · <Link href={`/admin/ofertas/${h.deal.id}`} className="font-semibold hover:text-brand-700">{h.deal.title.slice(0, 50)}</Link>
                  <p className="text-ink-soft">{h.reason.slice(0, 200)} <span className="text-muted">({h.actor === "system" ? "automático" : "admin"})</span></p>
                </li>
              ))}
            </ul>
            <Link href="/admin/logs" className="mt-3 inline-block text-sm font-semibold text-brand-700 hover:underline">Ver todos os logs</Link>
          </Panel>
        </div>
      </div>
    </>
  );
}
