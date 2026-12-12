/**
 * Tarefas automáticas SEM Redis (desenvolvimento local ou servidores sem Redis), em um laço simples:
 *  - busca e processa as mensagens dos grupos do WhatsApp;
 *  - expira ofertas com prazo vencido e publica as agendadas;
 *  - usa um lock do PostgreSQL para nunca rodar duas instâncias ao mesmo tempo.
 * Preço e estoque são conferidos manualmente pela equipe.
 *
 * Uso: npm run monitor
 */
import "@/lib/load-env";
import { prisma } from "@/lib/db/prisma";
import { env } from "@/lib/env";
import { getSettings } from "@/services/settings/settings";
import { expirationProcessor, analyticsProcessor } from "@/services/jobs/processors";
import { audit } from "@/services/audit/audit";
import { processPendingInbound } from "@/services/whatsapp/inbound";
import { processPendingGroupMessages } from "@/services/whatsapp/capture";
import { pollEvolutionMessages } from "@/services/whatsapp/poll";

const LOCK_KEY = 72_310_001; // identificador do advisory lock deste projeto
let running = true;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Mensagens dos grupos: busca na Evolution a cada 5 s (oferta chegou, aparece). Funciona mesmo quando o webhook não alcança este computador.
 */
async function whatsappLoop() {
  let last = "";
  while (running) {
    try {
      if ((await getSettings())["whatsapp.enabled"]) {
        const r = await pollEvolutionMessages();
        if (r && (r.stored || (!r.ok && r.message !== last))) console.log(`[monitor] WhatsApp: ${r.message}`);
        last = r?.message ?? "";
        await processPendingGroupMessages(20);
      } else if (last !== "off") {
        last = "off";
        console.log("[monitor] WhatsApp desligado: ative em Curadoria → Regras para ler os grupos.");
      }
    } catch (e) {
      console.error("[monitor] WhatsApp:", (e as Error).message);
    }
    for (let i = 0; running && i < 5; i++) await sleep(1000);
  }
}

let cycles = 0;
async function cycle() {
  const s = await getSettings();
  await expirationProcessor();
  // Limpeza de hora em hora: sessões vencidas e listas de visitantes abandonadas
  if (cycles++ % 60 === 0) await analyticsProcessor().catch(() => undefined);
  const inbound = s["whatsapp.enabled"] ? await processPendingInbound(20) : null;
  return { checked: 0, ...(inbound ? { whatsapp: inbound.processed } : {}) };
}

async function main() {
  env();
  // O banco pode estar terminando de iniciar: tenta por até 60 s antes de desistir
  let rows: Array<{ locked: boolean }> = [];
  for (let attempt = 1; ; attempt++) {
    try {
      rows = await prisma.$queryRaw<Array<{ locked: boolean }>>`SELECT pg_try_advisory_lock(${LOCK_KEY}) AS locked`;
      break;
    } catch (e) {
      if (attempt >= 12) throw e;
      await sleep(5000);
    }
  }
  if (!rows[0]?.locked) {
    console.error("[monitor] Já existe outro monitor rodando para este banco. Encerrando.");
    process.exit(1);
  }
  const stop = () => {
    running = false;
    console.log("[monitor] Encerrando após a verificação atual...");
  };
  process.on("SIGINT", stop);
  process.on("SIGTERM", stop);
  console.log("[monitor] Iniciado (sem Redis). Ctrl+C para parar.");
  const whatsapp = whatsappLoop();

  while (running) {
    const started = Date.now();
    try {
      const r = await cycle();
      if (!("checked" in r) || r.checked || ("whatsapp" in r && r.whatsapp)) console.log(`[monitor] Ciclo concluído: ${JSON.stringify(r)}`);
    } catch (e) {
      console.error("[monitor] Erro no ciclo:", (e as Error).message);
      await audit("WORKER_ERROR", "ERROR", `Monitor: erro no ciclo: ${(e as Error).message}`);
    }
    // Novo ciclo a cada 1 min (mensagens do WhatsApp pendentes)
    const wait = Math.max(5_000, 60_000 - (Date.now() - started));
    for (let waited = 0; running && waited < wait; waited += 1000) await sleep(1000);
  }
  await whatsapp;
  await prisma.$queryRaw`SELECT pg_advisory_unlock(${LOCK_KEY})`;
  await prisma.$disconnect();
  process.exit(0);
}

main().catch(async (e) => {
  console.error("[monitor] Falha ao iniciar:", e);
  await prisma.$disconnect().catch(() => undefined);
  process.exit(1);
});
