/**
 * Processo de workers (PM2: faisca-worker). Executa as filas com:
 * retentativas + backoff (opções padrão do job), concorrência controlada,
 * logs e histórico em JobRun.
 */
import "@/lib/load-env"; // deve ser o primeiro import
import { Worker, type Job, type Processor } from "bullmq";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";
import { getRedis, redisPrefix } from "@/lib/queue/redis";
import { QUEUES, type QueueName } from "@/lib/queue/queues";
import { syncSchedulers } from "@/lib/queue/schedulers";
import { env } from "@/lib/env";
import { audit } from "@/services/audit/audit";
import {
  aiProcessor,
  analyticsProcessor,
  expirationProcessor,
  importProcessor,
} from "@/services/jobs/processors";

function withJobRun(queue: QueueName, fn: Processor): Processor {
  return async (job: Job) => {
    const started = Date.now();
    const run = await prisma.jobRun
      .create({ data: { queue, jobName: job.name, jobId: job.id ?? null, attempt: job.attemptsMade + 1 } })
      .catch(() => null);
    try {
      const result = await fn(job);
      if (run) {
        await prisma.jobRun.update({
          where: { id: run.id },
          data: { status: "COMPLETED", finishedAt: new Date(), durationMs: Date.now() - started, result: result == null ? Prisma.JsonNull : (JSON.parse(JSON.stringify(result)) as Prisma.InputJsonValue) },
        });
      }
      return result;
    } catch (e) {
      const msg = (e as Error).message?.slice(0, 1000) ?? "erro";
      console.error(`[${queue}] ${job.name} #${job.id} falhou (tentativa ${job.attemptsMade + 1}): ${msg}`);
      if (run) {
        await prisma.jobRun
          .update({ where: { id: run.id }, data: { status: "FAILED", finishedAt: new Date(), durationMs: Date.now() - started, errorMessage: msg } })
          .catch(() => undefined);
      }
      await audit("WORKER_ERROR", "ERROR", `${queue}/${job.name} falhou (tentativa ${job.attemptsMade + 1}): ${msg}`, {
        dealId: typeof job.data?.dealId === "string" ? job.data.dealId : null,
        context: { jobId: job.id, queue },
      });
      throw e;
    }
  };
}

async function main() {
  env(); // falha cedo se o .env estiver incompleto
  const redis = getRedis();
  if (redis.status === "wait") await redis.connect();
  const concurrency = Number(process.env.WORKER_CONCURRENCY || 2);
  const base = { connection: redis, prefix: `${redisPrefix()}:bull` };

  const workers = [
    new Worker(QUEUES.AI_ANALYSIS, withJobRun(QUEUES.AI_ANALYSIS, aiProcessor), { ...base, concurrency: 1 }),
    new Worker(QUEUES.PRODUCT_IMPORT, withJobRun(QUEUES.PRODUCT_IMPORT, importProcessor), { ...base, concurrency }),
    new Worker(QUEUES.DEAL_EXPIRATION, withJobRun(QUEUES.DEAL_EXPIRATION, expirationProcessor), { ...base, concurrency: 1 }),
    new Worker(QUEUES.ANALYTICS_PROCESSING, withJobRun(QUEUES.ANALYTICS_PROCESSING, analyticsProcessor), { ...base, concurrency: 1 }),
  ];
  for (const w of workers) {
    w.on("failed", (job, err) => console.warn(`[worker] ${w.name}/${job?.name} falhou: ${err.message}`));
    w.on("error", (err) => console.error(`[worker] ${w.name}: ${err.message}`));
  }

  const plan = await syncSchedulers();
  console.log("[worker] agendamentos:", JSON.stringify(plan));
  // Reaplica agendamentos periodicamente para refletir mudanças feitas no painel
  const resync = setInterval(() => syncSchedulers().catch((e) => console.error("[worker] resync", e.message)), 5 * 60_000);

  const shutdown = async (signal: string) => {
    console.log(`[worker] ${signal} recebido, encerrando...`);
    clearInterval(resync);
    await Promise.allSettled(workers.map((w) => w.close()));
    await prisma.$disconnect();
    redis.disconnect();
    process.exit(0);
  };
  process.on("SIGINT", () => void shutdown("SIGINT"));
  process.on("SIGTERM", () => void shutdown("SIGTERM"));
  console.log(`[worker] ${workers.length} filas ativas (concorrência ${concurrency}).`);
}

main().catch((e) => {
  console.error("[worker] falha ao iniciar:", e);
  process.exit(1);
});
