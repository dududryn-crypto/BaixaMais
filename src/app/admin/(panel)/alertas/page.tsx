import Link from "next/link";
import { prisma } from "@/lib/db/prisma";
import { PageHeader } from "@/components/admin/ui";
import { Badge, EmptyState } from "@/components/ui/primitives";
import { SubmitButton } from "@/components/ui/submit-button";
import { formatDateTime } from "@/lib/utils/format";
import { markAlertsReadAction } from "../actions";

export const metadata = { title: "Alertas" };

export default async function AlertsPage() {
  const alerts = await prisma.adminAlert.findMany({ orderBy: [{ readAt: { sort: "asc", nulls: "first" } }, { createdAt: "desc" }], take: 100 });
  const unread = alerts.filter((a) => !a.readAt).length;
  return (
    <>
      <PageHeader
        title="Alertas"
        description="Ofertas encerradas, mudanças de preço e falhas de verificação."
        actions={unread > 0 ? <form action={markAlertsReadAction}><SubmitButton variant="secondary" size="sm">Marcar todos como lidos</SubmitButton></form> : undefined}
      />
      {alerts.length === 0 ? (
        <EmptyState title="Nenhum alerta">Avisos do sistema aparecem aqui.</EmptyState>
      ) : (
        <ul className="space-y-3">
          {alerts.map((a) => (
            <li key={a.id} className={`rounded-2xl border bg-white p-4 ${a.readAt ? "border-line opacity-70" : "border-brand-400"}`}>
              <div className="flex flex-wrap items-center gap-2">
                <Badge tone={a.severity === "CRITICAL" ? "bad" : a.severity === "WARNING" ? "warn" : "info"}>{a.severity === "CRITICAL" ? "Crítico" : a.severity === "WARNING" ? "Atenção" : "Info"}</Badge>
                <span className="text-xs text-muted">{formatDateTime(a.createdAt)}</span>
                <span className="flex-1" />
                {a.dealId && <Link href={`/admin/ofertas/${a.dealId}`} className="text-sm font-semibold text-brand-700">Abrir oferta</Link>}
                {!a.readAt && (
                  <form action={markAlertsReadAction}><input type="hidden" name="id" value={a.id} /><SubmitButton variant="ghost" size="sm">Marcar como lido</SubmitButton></form>
                )}
              </div>
              <p className="mt-2 font-semibold">{a.title}</p>
              <p className="mt-1 text-sm text-ink-soft">{a.message}</p>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
