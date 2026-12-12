import type { Job } from "bullmq";
import { prisma } from "@/lib/db/prisma";
import { expireDueDeals } from "@/services/monitoring/monitor";
import { analyzeProduct } from "@/services/ai/product-analyzer";
import { processPendingInbound } from "@/services/whatsapp/inbound";

type Data = Record<string, unknown>;
const str = (d: Data, k: string) => {
  const v = d[k];
  if (typeof v !== "string" || !v) throw new Error(`Parâmetro ausente: ${k}`);
  return v;
};

export async function aiProcessor(job: Job<Data>) {
  if (job.name === "prepare-editorial" || job.name === "analyze-product") {
    const r = await analyzeProduct(str(job.data, "dealId"), { force: Boolean(job.data.force) });
    return { status: r.status, model: r.model, tags: r.analysis?.tags ?? [] };
  }
  return { skipped: job.name };
}

/** Mensagens do WhatsApp pendentes (o webhook já tenta processar na hora; isto é a rede de segurança) */
export async function importProcessor(job: Job<Data>) {
  if (job.name === "tick") return processPendingInbound(20);
  return { skipped: job.name };
}

export async function expirationProcessor() {
  const now = new Date();
  const expired = await expireDueDeals(now);
  // Agendadas cujo horário chegou passam a PUBLISHED (já eram visíveis por publishedAt <= agora)
  const scheduled = await prisma.deal.updateMany({ where: { status: "SCHEDULED", publishedAt: { lte: now } }, data: { status: "PUBLISHED" } });
  return { expired, scheduledPublished: scheduled.count };
}

export async function analyticsProcessor() {
  // Sessões expiradas (implementado aqui para o worker não depender do runtime do Next)
  const sessions = (await prisma.adminSession.deleteMany({ where: { expiresAt: { lt: new Date() } } })).count;
  const oldRuns = await prisma.jobRun.deleteMany({ where: { startedAt: { lt: new Date(Date.now() - 60 * 86_400_000) } } });
  // Contas de clientes: sessões vencidas e listas de visitantes sem uso há 90 dias
  const userSessions = (await prisma.userSession.deleteMany({ where: { expiresAt: { lt: new Date() } } })).count;
  const visitorItems = (await prisma.savedItem.deleteMany({ where: { userId: null, updatedAt: { lt: new Date(Date.now() - 90 * 86_400_000) } } })).count;
  return { sessionsPurged: sessions, jobRunsPurged: oldRuns.count, userSessionsPurged: userSessions, visitorItemsPurged: visitorItems };
}
