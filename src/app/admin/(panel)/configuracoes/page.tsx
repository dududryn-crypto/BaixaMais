import { prisma } from "@/lib/db/prisma";
import { requireAdmin } from "@/lib/auth/session";
import { getSettings } from "@/services/settings/settings";
import { aiStatus } from "@/services/ai/ai-runtime";
import { queueCounts } from "@/lib/queue/queues";
import { redisIsUp } from "@/lib/queue/redis";
import { PageHeader, Panel } from "@/components/admin/ui";
import { SettingsForm } from "@/components/admin/settings-form";
import { Badge, Notice } from "@/components/ui/primitives";
import { formatDateTime, formatNumber } from "@/lib/utils/format";

export const metadata = { title: "Configurações" };

export default async function SettingsPage() {
  const admin = await requireAdmin();
  const [s, ai, usage, runs, redisUp] = await Promise.all([
    getSettings(),
    aiStatus().catch(() => null),
    prisma.aiUsage.groupBy({ by: ["task", "model"], where: { createdAt: { gte: new Date(Date.now() - 30 * 86_400_000) } }, _sum: { inputTokens: true, outputTokens: true, estimatedCostUsd: true }, _count: { _all: true } }),
    prisma.jobRun.findMany({ orderBy: { startedAt: "desc" }, take: 15 }),
    redisIsUp(800),
  ]);
  const queues = redisUp ? await queueCounts() : null;
  return (
    <>
      <PageHeader title="Configurações" description="Ajustes de IA, comunidade e contas. Chaves ficam somente no .env do servidor." />
      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_24rem]">
        <Panel>
          {admin.role === "OWNER" ? (
            <SettingsForm s={s} />
          ) : (
            <Notice tone="info">Somente o perfil Proprietário pode alterar configurações.</Notice>
          )}
        </Panel>
        <div className="space-y-6">
          <Panel title="Status da IA">
            {ai ? (
              <dl className="space-y-2 text-sm">
                <div className="flex justify-between"><dt className="text-muted">Ativada</dt><dd>{ai.enabled ? <Badge tone="good">Sim</Badge> : <Badge>Não</Badge>}</dd></div>
                <div className="flex justify-between"><dt className="text-muted">Chave e modelo</dt><dd>{ai.configured ? <Badge tone="good">OK</Badge> : <Badge tone="warn">Faltando</Badge>}</dd></div>
                <div className="flex justify-between"><dt className="text-muted">Gasto estimado no mês</dt><dd className="tabular">{ai.costKnown ? `US$ ${ai.spentUsd.toFixed(2)} / ${ai.budgetUsd}` : "Preços não informados"}</dd></div>
              </dl>
            ) : <p className="text-sm text-muted">Indisponível.</p>}
            <h3 className="mt-5 text-sm font-bold">Consumo (30 dias)</h3>
            {usage.length === 0 ? <p className="mt-1 text-sm text-muted">Nenhum uso registrado.</p> : (
              <table className="mt-2 w-full text-xs">
                <thead className="text-left text-muted"><tr><th className="pb-1 font-medium">Tarefa</th><th className="pb-1 text-right font-medium">Chamadas</th><th className="pb-1 text-right font-medium">Tokens</th><th className="pb-1 text-right font-medium">US$</th></tr></thead>
                <tbody>
                  {usage.map((u) => (
                    <tr key={`${u.task}-${u.model}`} title={u.model}>
                      <td className="py-1">{u.task}</td>
                      <td className="tabular py-1 text-right">{u._count._all}</td>
                      <td className="tabular py-1 text-right">{formatNumber((u._sum.inputTokens ?? 0) + (u._sum.outputTokens ?? 0))}</td>
                      <td className="tabular py-1 text-right">{u._sum.estimatedCostUsd ? Number(u._sum.estimatedCostUsd).toFixed(4) : "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </Panel>
          <Panel title="Filas de processamento">
            {!queues ? (
              <p className="text-sm text-muted">Sem Redis (normal no modo local): o WhatsApp e as ofertas agendadas são processados pelo monitor.</p>
            ) : (
              <table className="w-full text-xs">
                <thead className="text-left text-muted"><tr><th className="pb-1 font-medium">Fila</th><th className="pb-1 text-right font-medium">Espera</th><th className="pb-1 text-right font-medium">Ativos</th><th className="pb-1 text-right font-medium">Falhas</th></tr></thead>
                <tbody>
                  {Object.entries(queues).map(([name, c]) => (
                    <tr key={name}><td className="py-1">{name}</td><td className="tabular py-1 text-right">{(c.waiting ?? 0) + (c.delayed ?? 0)}</td><td className="tabular py-1 text-right">{c.active ?? 0}</td><td className="tabular py-1 text-right">{c.failed ?? 0}</td></tr>
                  ))}
                </tbody>
              </table>
            )}
            <h3 className="mt-5 text-sm font-bold">Execuções recentes</h3>
            <ul className="mt-2 space-y-1.5 text-xs">
              {runs.map((r) => (
                <li key={r.id} className="flex items-center gap-2">
                  <Badge tone={r.status === "COMPLETED" ? "good" : r.status === "FAILED" ? "bad" : "info"}>{r.status === "COMPLETED" ? "OK" : r.status === "FAILED" ? "Falha" : "..."}</Badge>
                  <span className="flex-1 truncate" title={r.errorMessage ?? undefined}>{r.queue} / {r.jobName}</span>
                  <span className="text-muted">{formatDateTime(r.startedAt)}</span>
                </li>
              ))}
              {runs.length === 0 && <li className="text-muted">Nenhuma execução registrada. O worker está rodando?</li>}
            </ul>
          </Panel>
        </div>
      </div>
    </>
  );
}
