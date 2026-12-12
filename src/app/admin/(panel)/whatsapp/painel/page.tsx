import Link from "next/link";
import { requireAdmin } from "@/lib/auth/session";
import { centralStats } from "@/services/whatsapp/capture";
import { PageHeader, Panel, Stat } from "@/components/admin/ui";
import { BarList } from "@/components/admin/charts";
import { CentralTabs } from "@/components/admin/central-tabs";
import { AskCentral } from "@/components/admin/central-client";
import { formatDateTime, formatNumber } from "@/lib/utils/format";
import { prisma } from "@/lib/db/prisma";
import { SubmitButton } from "@/components/ui/submit-button";
import { captureReprocessAction } from "../../actions";

export const metadata = { title: "Indicadores da Central" };
export const dynamic = "force-dynamic";

export default async function CentralDashboard() {
  await requireAdmin("EDITOR");
  const [s, failedList] = await Promise.all([
    centralStats(14),
    prisma.inboundMessage.findMany({ where: { kind: "group", status: "FAILED" }, orderBy: { receivedAt: "desc" }, take: 15, select: { id: true, text: true, errorMessage: true, receivedAt: true, group: { select: { name: true, jid: true } } } }),
  ]);
  const maxDay = Math.max(1, ...s.daily.map((d) => Math.max(d.messages, d.captures)));
  return (
    <>
      <PageHeader title="Indicadores da Central" description="Números calculados direto do banco a partir das mensagens e capturas reais." />
      <CentralTabs active="/admin/whatsapp/painel" />

      <Panel title="Pergunte à Central" description="Consulte os dados em linguagem natural. Somente leitura." className="mb-6">
        <AskCentral />
      </Panel>

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Stat label="Mensagens recebidas" value={formatNumber(s.messages)} hint={`${formatNumber(s.ignored)} filtradas como irrelevantes`} />
        <Stat label="Ofertas identificadas" value={formatNumber(s.captures)} hint={`${formatNumber(s.duplicates)} duplicidades consolidadas`} />
        <Stat label="Pendentes" value={<Link href="/admin/whatsapp?status=PENDING" className="hover:text-brand-700">{formatNumber(s.pending)}</Link>} hint="Inclui Revisar e Em análise" />
        <Stat label="Taxa de aproveitamento" value={s.useRate === null ? "—" : `${s.useRate}%`} hint={`${formatNumber(s.added)} adicionadas, ${formatNumber(s.discarded)} descartadas`} />
      </div>
      {failedList.length > 0 && (
        <Panel title={`Erros de processamento (${s.failed})`} description="As mensagens continuam guardadas. Reprocesse depois de corrigir a causa (ex.: IA ou rede)." className="mt-6">
          <ul className="divide-y divide-line-soft text-sm">
            {failedList.map((m) => (
              <li key={m.id} className="flex flex-wrap items-start justify-between gap-3 py-2.5">
                <div className="min-w-0 flex-1">
                  <p className="text-xs text-muted">{m.group?.name ?? m.group?.jid ?? "Grupo"} · {formatDateTime(m.receivedAt)}</p>
                  <p className="line-clamp-2 break-words">{m.text}</p>
                  <p className="text-xs text-bad">{m.errorMessage}</p>
                </div>
                <form action={captureReprocessAction}>
                  <input type="hidden" name="messageId" value={m.id} />
                  <input type="hidden" name="returnTo" value="/admin/whatsapp/painel" />
                  <SubmitButton size="sm" variant="secondary">Reprocessar</SubmitButton>
                </form>
              </li>
            ))}
          </ul>
        </Panel>
      )}

      <Panel title="Volume por dia (14 dias)" className="mt-6">
        <div className="flex h-40 items-end gap-1.5">
          {s.daily.map((d) => (
            <div key={String(d.day)} className="flex flex-1 flex-col items-center gap-1" title={`${new Date(d.day).toLocaleDateString("pt-BR")}: ${d.messages} mensagens, ${d.captures} ofertas`}>
              <div className="flex w-full flex-1 items-end gap-0.5">
                <div className="flex-1 rounded-t bg-brand-100" style={{ height: `${(d.messages / maxDay) * 100}%` }} />
                <div className="flex-1 rounded-t bg-brand-500" style={{ height: `${(d.captures / maxDay) * 100}%` }} />
              </div>
              <span className="text-[0.6rem] text-muted">{new Date(d.day).toLocaleDateString("pt-BR", { day: "2-digit", timeZone: "UTC" })}</span>
            </div>
          ))}
        </div>
        <p className="mt-2 flex gap-4 text-xs text-muted">
          <span className="inline-flex items-center gap-1.5"><span className="size-2.5 rounded-sm bg-brand-100" /> Mensagens</span>
          <span className="inline-flex items-center gap-1.5"><span className="size-2.5 rounded-sm bg-brand-500" /> Ofertas identificadas</span>
        </p>
      </Panel>

      <div className="mt-6 grid gap-6 lg:grid-cols-3">
        <Panel title="Grupos mais produtivos">
          {s.topGroups.length ? (
            <ul className="divide-y divide-line-soft text-sm">
              {s.topGroups.map((g) => (
                <li key={g.id} className="flex items-center justify-between gap-2 py-2">
                  <Link href={`/admin/whatsapp?grupo=${g.id}`} className="min-w-0 truncate font-medium hover:text-brand-700">{g.name}</Link>
                  <span className="tabular shrink-0 text-xs text-muted">{g.added}/{g.total} aproveitadas · {g.duplicates} dup.</span>
                </li>
              ))}
            </ul>
          ) : <p className="text-sm text-muted">Ainda sem dados.</p>}
        </Panel>
        <Panel title="Lojas mais recorrentes">
          {s.topStores.length ? <BarList items={s.topStores.map((x) => ({ label: x.label, value: x.count }))} /> : <p className="text-sm text-muted">Ainda sem dados.</p>}
        </Panel>
        <Panel title="Produtos mais capturados">
          {s.topProducts.length ? (
            <ul className="divide-y divide-line-soft text-sm">
              {s.topProducts.map((p) => (
                <li key={p.id} className="flex items-center justify-between gap-2 py-2">
                  <span className="min-w-0 truncate">{p.title}</span>
                  <span className="tabular shrink-0 text-xs text-muted">{p.sourcesCount}×</span>
                </li>
              ))}
            </ul>
          ) : <p className="text-sm text-muted">Ainda sem dados.</p>}
        </Panel>
      </div>
    </>
  );
}
