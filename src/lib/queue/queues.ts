import { Queue, type JobsOptions } from "bullmq";
import { getRedis, redisIsUp, redisPrefix } from "./redis";

export const QUEUES = {
  RADAR_SEARCH: "radar-search",
  PRODUCT_IMPORT: "product-import",
  AI_ANALYSIS: "ai-analysis",
  PRICE_MONITORING: "price-monitoring",
  AVAILABILITY_CHECK: "availability-check",
  DEAL_EXPIRATION: "deal-expiration",
  ANALYTICS_PROCESSING: "analytics-processing",
} as const;

export type QueueName = (typeof QUEUES)[keyof typeof QUEUES];

/** Padrão: retentativas com backoff exponencial e limpeza automática do histórico no Redis. */
export const DEFAULT_JOB_OPTIONS: JobsOptions = {
  attempts: 4,
  backoff: { type: "exponential", delay: 30_000 },
  removeOnComplete: { age: 7 * 86400, count: 1000 },
  removeOnFail: { age: 30 * 86400, count: 5000 },
};

const globalForQueues = globalThis as unknown as { queues?: Map<string, Queue> };

export function getQueue(name: QueueName): Queue {
  globalForQueues.queues ??= new Map();
  let q = globalForQueues.queues.get(name);
  if (!q) {
    q = new Queue(name, { connection: getRedis(), prefix: `${redisPrefix()}:bull`, defaultJobOptions: DEFAULT_JOB_OPTIONS });
    globalForQueues.queues.set(name, q);
  }
  return q;
}

/**
 * Enfileira com deduplicação (BullMQ `deduplication`): um mesmo trabalho (ex.: checar a
 * oferta X) não é enfileirado de novo enquanto o anterior estiver pendente ou rodando.
 * Depois que termina, pode ser enfileirado normalmente no próximo ciclo.
 */
export async function enqueue<T extends object>(queue: QueueName, name: string, data: T, opts: JobsOptions & { dedupeKey?: string } = {}) {
  const { dedupeKey, ...rest } = opts;
  // Sem isso, com maxRetriesPerRequest=null o comando esperaria indefinidamente
  if (!(await redisIsUp(1500))) throw new Error("Redis indisponível: não foi possível enfileirar a tarefa.");
  return getQueue(queue).add(name, data, { ...rest, ...(dedupeKey ? { deduplication: { id: `${name}__${dedupeKey}` } } : {}) });
}

export async function queueCounts() {
  const out: Record<string, Record<string, number>> = {};
  for (const name of Object.values(QUEUES)) {
    try {
      out[name] = await getQueue(name).getJobCounts("waiting", "active", "delayed", "failed", "completed");
    } catch {
      out[name] = {};
    }
  }
  return out;
}
