import { getSettings } from "@/services/settings/settings";
import { getQueue, QUEUES } from "./queues";

/**
 * Agendamentos recorrentes (BullMQ Job Schedulers). Idempotente: pode ser chamado
 * a cada inicialização do worker ou após salvar configurações.
 * Cada "tick" apenas descobre o que está vencido e enfileira trabalhos individuais.
 */
export async function syncSchedulers() {
  const s = await getSettings();

  const plan: Array<{ queue: (typeof QUEUES)[keyof typeof QUEUES]; id: string; every: number; enabled: boolean }> = [
    // Dependiam das APIs das lojas: desligados (remove agendamentos antigos do Redis)
    { queue: QUEUES.AVAILABILITY_CHECK, id: "availability-tick", every: 60 * 60_000, enabled: false },
    { queue: QUEUES.PRICE_MONITORING, id: "price-tick", every: 60 * 60_000, enabled: false },
    { queue: QUEUES.RADAR_SEARCH, id: "radar-tick", every: 60 * 60_000, enabled: false },
    { queue: QUEUES.DEAL_EXPIRATION, id: "expiration-tick", every: 5 * 60_000, enabled: true },
    { queue: QUEUES.PRODUCT_IMPORT, id: "inbound-tick", every: 60_000, enabled: s["whatsapp.enabled"] },
    { queue: QUEUES.ANALYTICS_PROCESSING, id: "analytics-tick", every: 60 * 60_000, enabled: true },
  ];

  for (const p of plan) {
    const q = getQueue(p.queue);
    if (p.enabled) {
      await q.upsertJobScheduler(p.id, { every: p.every }, { name: "tick", data: {} });
    } else {
      await q.removeJobScheduler(p.id);
    }
  }
  return plan.map(({ queue, id, every, enabled }) => ({ queue, id, everyMinutes: Math.round(every / 60_000), enabled }));
}
