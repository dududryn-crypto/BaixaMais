import Link from "next/link";
import { ctr, dailySeries, dashboardMetrics, sourceBreakdown, topDeals } from "@/services/analytics/reports";
import { PageHeader, Panel, Stat, StatusBadge, AvailabilityBadge, Flash } from "@/components/admin/ui";
import { BarList, TrafficChart } from "@/components/admin/charts";
import { formatBRL } from "@/lib/utils/money";
import { cn, formatNumber, formatPercent, timeAgo } from "@/lib/utils/format";
import { ButtonLink, Badge, EmptyState } from "@/components/ui/primitives";
import { DemoBadge } from "@/components/products/deal-card";

export const metadata = { title: "Dashboard" };

const PERIODS = [7, 30, 90];

type Props = { searchParams: Promise<{ erro?: string; periodo?: string }> };

export default async function DashboardPage({ searchParams }: Props) {
  const sp = await searchParams;
  const days = PERIODS.find((d) => String(d) === sp.periodo) ?? 7;
  const [m, series, top, sources] = await Promise.all([dashboardMetrics(), dailySeries(days), topDeals(days, 10), sourceBreakdown(days)]);
  const views = series.reduce((n, d) => n + d.views, 0);
  const clicks = series.reduce((n, d) => n + d.clicks, 0);

  return (
    <>
      <Flash erro={sp.erro} />
      <PageHeader
        title="Dashboard"
        description="Suas ofertas e os acessos do site. Robôs não entram na contagem."
        actions={
          <>
            <div className="flex rounded-lg border border-line bg-white p-0.5 text-sm font-semibold">
              {PERIODS.map((d) => (
                <Link key={d} href={`/admin/dashboard?periodo=${d}`} aria-current={d === days ? "true" : undefined} className={cn("rounded-md px-3 py-1", d === days && "bg-ink text-white")}>{d} dias</Link>
              ))}
            </div>
            <ButtonLink href="/admin/ofertas/nova">Cadastrar oferta</ButtonLink>
          </>
        }
      />
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Stat label="Ofertas no ar" value={formatNumber(m.live)} hint="Visíveis no site agora" />
        <Stat label="Visualizações" value={formatNumber(views)} hint={`Últimos ${days} dias`} />
        <Stat label="Cliques" value={formatNumber(clicks)} hint={`Últimos ${days} dias`} />
        <Stat label="CTR" value={formatPercent(ctr(clicks, views), 1)} hint="Cliques ÷ visualizações" />
      </div>

      <div className="mt-6 grid gap-6 xl:grid-cols-[2fr_1fr]">
        <Panel title="Visualizações e cliques por dia">
          <TrafficChart data={series} />
        </Panel>
        <Panel title="Alertas" actions={<Link href="/admin/alertas" className="text-sm font-semibold text-brand-700">Ver todos</Link>}>
          {m.alerts.length === 0 ? (
            <p className="text-sm text-muted">Nenhum alerta pendente.</p>
          ) : (
            <ul className="space-y-3">
              {m.alerts.map((a) => (
                <li key={a.id} className="text-sm">
                  <div className="flex items-center gap-2">
                    <Badge tone={a.severity === "CRITICAL" ? "bad" : a.severity === "WARNING" ? "warn" : "info"}>{a.severity === "CRITICAL" ? "Crítico" : a.severity === "WARNING" ? "Atenção" : "Info"}</Badge>
                    <span className="text-xs text-muted">{timeAgo(a.createdAt)}</span>
                  </div>
                  <p className="mt-1 font-medium">{a.title}</p>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-[2fr_1fr]">
        <Panel title="Ofertas mais acessadas" description={`Últimos ${days} dias`}>
          {top.length === 0 ? (
            <EmptyState title="Sem acessos no período" />
          ) : (
            <table className="w-full text-sm">
              <thead className="text-left text-xs text-muted"><tr><th className="pb-2 font-medium">Oferta</th><th className="pb-2 text-right font-medium">Views</th><th className="pb-2 text-right font-medium">Cliques</th><th className="pb-2 text-right font-medium">CTR</th></tr></thead>
              <tbody className="divide-y divide-line">
                {top.map((t) => (
                  <tr key={t.id}>
                    <td className="py-2 pr-3"><Link href={`/admin/ofertas/${t.id}`} className="line-clamp-1 hover:text-brand-700">{t.title}</Link></td>
                    <td className="tabular py-2 text-right">{formatNumber(t.views)}</td>
                    <td className="tabular py-2 text-right">{formatNumber(t.clicks)}</td>
                    <td className="tabular py-2 text-right">{formatPercent(t.ctr, 1)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Panel>
        <Panel title="Origem dos acessos" description={`Últimos ${days} dias`}>
          {sources.length === 0 ? <p className="text-sm text-muted">Sem dados no período.</p> : <BarList items={sources.map((s) => ({ label: s.source, value: s.views }))} />}
        </Panel>
      </div>

      <Panel title="Últimas promoções" className="mt-6">
        {m.latest.length === 0 ? (
          <EmptyState title="Nenhuma oferta cadastrada" action={<ButtonLink href="/admin/ofertas/nova">Cadastrar a primeira</ButtonLink>}>
            Cadastre manualmente ou aproveite uma oferta da Central WhatsApp.
          </EmptyState>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-left text-xs text-muted">
                <tr><th className="pb-2 font-medium">Oferta</th><th className="pb-2 font-medium">Status</th><th className="pb-2 font-medium">Situação</th><th className="pb-2 text-right font-medium">Preço</th><th className="pb-2 text-right font-medium">Views</th><th className="pb-2 text-right font-medium">Cliques</th></tr>
              </thead>
              <tbody className="divide-y divide-line">
                {m.latest.map((d) => (
                  <tr key={d.id}>
                    <td className="max-w-xs py-2.5 pr-3"><Link href={`/admin/ofertas/${d.id}`} className="line-clamp-1 font-medium hover:text-brand-700">{d.title}</Link>{d.isDemo && <DemoBadge />}</td>
                    <td className="py-2.5"><StatusBadge status={d.status} /></td>
                    <td className="py-2.5"><AvailabilityBadge value={d.availability} /></td>
                    <td className="tabular py-2.5 text-right">{formatBRL(d.promotionalPrice.toString())}</td>
                    <td className="tabular py-2.5 text-right">{formatNumber(d.viewCount)}</td>
                    <td className="tabular py-2.5 text-right">{formatNumber(d.clickCount)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>
    </>
  );
}
