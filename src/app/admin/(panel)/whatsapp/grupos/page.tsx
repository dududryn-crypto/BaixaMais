import { requireAdmin } from "@/lib/auth/session";
import { env } from "@/lib/env";
import { getSettings } from "@/services/settings/settings";
import { listGroups } from "@/services/whatsapp/groups";
import { getPollState } from "@/services/whatsapp/poll";
import { Flash, PageHeader, Panel } from "@/components/admin/ui";
import { CentralTabs } from "@/components/admin/central-tabs";
import { SelectAll } from "@/components/admin/select-all";
import { SubmitButton } from "@/components/ui/submit-button";
import { EmptyState, Notice } from "@/components/ui/primitives";
import { formatDateTime, formatNumber } from "@/lib/utils/format";
import { groupMonitorAction, groupSyncAction } from "../../actions";

export const metadata = { title: "Grupos monitorados" };
export const dynamic = "force-dynamic";

type Props = { searchParams: Promise<Record<string, string | undefined>> };

export default async function GroupsPage({ searchParams }: Props) {
  await requireAdmin("ADMIN");
  const sp = await searchParams;
  const [groups, s, poll] = await Promise.all([listGroups(), getSettings(), getPollState()]);
  const e = env();
  const webhook = `${e.APP_URL.replace(/\/$/, "")}/api/webhooks/evolution`;
  return (
    <>
      <PageHeader title="Grupos monitorados" description="Escolha de quais grupos a Central lê as mensagens. Grupos fora do monitoramento só têm a contagem de mensagens registrada; o conteúdo não é gravado." />
      <CentralTabs active="/admin/whatsapp/grupos" />
      <Flash ok={sp.ok} erro={sp.erro} detail={sp.detail} />

      {(!s["whatsapp.enabled"] || !e.EVOLUTION_WEBHOOK_TOKEN) && (
        <div className="mb-6">
          <Notice tone="warn" title="Recebimento desligado">
            {!s["whatsapp.enabled"] && "Ative o WhatsApp em Curadoria → Regras. "}
            {!e.EVOLUTION_WEBHOOK_TOKEN && "Defina EVOLUTION_WEBHOOK_TOKEN no .env (mín. 24 caracteres). "}
            Sem isso nenhuma mensagem chega à Central.
          </Notice>
        </div>
      )}

      <Panel title="Conexão com a Evolution API" className="mb-6">
        <ol className="list-decimal space-y-1.5 pl-5 text-sm text-ink-soft">
          <li>Na instância da Evolution, configure o webhook para <code className="rounded bg-paper px-1">{webhook}?token=SEU_TOKEN</code> (ou envie o header <code className="rounded bg-paper px-1">x-faisca-token</code>).</li>
          <li>Eventos: <strong>MESSAGES_UPSERT</strong> (mensagens) e <strong>GROUPS_UPSERT</strong> (nomes dos grupos). Ligue “Webhook Base64” para que as imagens dos prints cheguem e possam ser lidas.</li>
          <li>Marque abaixo os grupos que devem alimentar a Central. Mensagens chegam em tempo real pelo webhook; pendências são retomadas automaticamente pelo monitor a cada minuto.</li>
        </ol>
        <p className="mt-4 text-sm text-ink-soft">
          <strong>Busca automática (a cada 30 s, dispensa o webhook):</strong>{" "}
          {poll ? (
            <span className={poll.ok ? "text-good" : "font-semibold text-red-700"}>
              {formatDateTime(new Date(poll.lastAt))} — {poll.message}
            </span>
          ) : (
            "ainda não rodou. Ela funciona com o monitor ligado (npm run start:local)."
          )}
        </p>
        <form action={groupSyncAction} className="mt-4">
          <SubmitButton variant="secondary" size="sm" pendingText="Buscando grupos...">Buscar grupos na Evolution API</SubmitButton>
          <span className="ml-3 text-xs text-muted">{e.EVOLUTION_API_URL && e.EVOLUTION_INSTANCE ? `Instância: ${e.EVOLUTION_INSTANCE}` : "Requer EVOLUTION_API_URL, EVOLUTION_API_KEY e EVOLUTION_INSTANCE no .env."}</span>
        </form>
      </Panel>

      {groups.length === 0 ? (
        <EmptyState title="Nenhum grupo ainda">Os grupos aparecem aqui quando enviam a primeira mensagem ou quando você busca a lista na Evolution API.</EmptyState>
      ) : (
        <form action={groupMonitorAction} id="groups-form" className="overflow-hidden rounded-2xl border border-line bg-white">
          <div className="flex flex-wrap items-center gap-2 border-b border-line px-4 py-2">
            <SelectAll formId="groups-form" />
            <SubmitButton name="monitored" value="1" size="sm">Monitorar selecionados</SubmitButton>
            <SubmitButton name="monitored" value="0" size="sm" variant="secondary">Parar de monitorar</SubmitButton>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-paper text-xs text-muted">
                <tr>
                  <th className="w-10 px-4 py-2" />
                  <th className="px-3 py-2 font-semibold">Grupo</th>
                  <th className="px-3 py-2 font-semibold">Coleta</th>
                  <th className="px-3 py-2 text-right font-semibold">Mensagens</th>
                  <th className="px-3 py-2 text-right font-semibold">Ofertas</th>
                  <th className="px-3 py-2 text-right font-semibold">Filtradas</th>
                  <th className="px-3 py-2 font-semibold">Última atividade</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line-soft">
                {groups.map((g) => (
                  <tr key={g.id}>
                    <td className="px-4 py-2.5"><input type="checkbox" name="ids" value={g.id} className="size-4 accent-brand-500" aria-label={`Selecionar ${g.name ?? g.jid}`} /></td>
                    <td className="px-3 py-2.5">
                      <span className="block font-semibold">{g.name ?? "Grupo sem nome"}</span>
                      <span className="font-mono text-[0.7rem] text-muted">{g.jid}</span>
                    </td>
                    <td className="px-3 py-2.5">
                      <span className={`rounded-full px-2 py-0.5 text-xs font-bold ${g.monitored ? "bg-good-soft text-good" : "bg-slate-100 text-ink-soft"}`}>{g.monitored ? "Monitorado" : "Desligado"}</span>
                    </td>
                    <td className="tabular px-3 py-2.5 text-right">{formatNumber(g.messageCount)}</td>
                    <td className="tabular px-3 py-2.5 text-right">{formatNumber(g.offerCount)}</td>
                    <td className="tabular px-3 py-2.5 text-right">{formatNumber(g.ignoredCount)}</td>
                    <td className="px-3 py-2.5 text-xs text-muted">{g.lastMessageAt ? formatDateTime(g.lastMessageAt) : "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </form>
      )}
    </>
  );
}
