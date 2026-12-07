import { z } from "zod";
import { prisma } from "@/lib/db/prisma";
import { env } from "@/lib/env";
import { parseEvolutionPayload, type ParsedMessage } from "./evolution";
import { resolveEvolutionInstance } from "./evolution-instance";
import { storeInbound } from "./inbound";

/**
 * Busca mensagens novas na Evolution API (POST /chat/findMessages/{instance}).
 * Necessário quando o site roda no computador (localhost): a Evolution, em outro servidor,
 * não consegue chamar o webhook. Só lê conversas de grupos; as regras de gravação são as
 * mesmas do webhook, e os dois podem funcionar juntos (a mensagem é idempotente pelo id).
 */
const STATE_KEY = "whatsapp.pollState";
const PAGE_SIZE = 100;
const MAX_PAGES = 20;
const MAX_GROUPS = 60;
const OVERLAP_MS = 10 * 60_000; // relê os últimos minutos: mensagens podem chegar atrasadas
const FIRST_RUN_MS = 60 * 60_000;
const MAX_BACKLOG_MS = 24 * 60 * 60_000;

const stateSchema = z.object({
  /** Até onde as mensagens já foram lidas (ms) */
  cursor: z.number().nullable().default(null),
  /** Mensagens já tratadas dentro da janela relida: [id, horário em ms] */
  seen: z.array(z.tuple([z.string(), z.number()])).default([]),
  lastAt: z.number(),
  ok: z.boolean(),
  message: z.string(),
});
export type PollState = z.infer<typeof stateSchema>;

export async function getPollState(): Promise<PollState | null> {
  const row = await prisma.setting.findUnique({ where: { key: STATE_KEY } });
  const r = stateSchema.safeParse(row?.value);
  return r.success ? r.data : null;
}

async function saveState(value: PollState) {
  await prisma.setting.upsert({ where: { key: STATE_KEY }, create: { key: STATE_KEY, value }, update: { value } });
}

/** v2: { messages: { records: [...] } } — v1: lista direta */
export function parseRecords(json: unknown): Array<Record<string, unknown>> | null {
  const m = json && typeof json === "object" && !Array.isArray(json) ? (json as { messages?: unknown }).messages : json;
  const list = Array.isArray(m) ? m : m && typeof m === "object" ? (m as { records?: unknown }).records : null;
  return Array.isArray(list) ? list.filter((r): r is Record<string, unknown> => Boolean(r) && typeof r === "object") : null;
}

const timeOf = (r: Record<string, unknown>) => Number(r.messageTimestamp) * 1000 || 0;
const jidOf = (r: Record<string, unknown>) => String((r.key as { remoteJid?: unknown } | null | undefined)?.remoteJid ?? "");

/** Uma rodada de busca. Nunca lança: o resultado fica salvo e aparece em Central WhatsApp → Grupos. */
export async function pollEvolutionMessages(fetchImpl: typeof fetch = fetch): Promise<{ ok: boolean; stored: number; message: string } | null> {
  const e = env();
  if (!e.EVOLUTION_API_URL || !e.EVOLUTION_API_KEY) return null;
  const now = Date.now();
  const prev = await getPollState();
  try {
    const instance = await resolveEvolutionInstance(fetchImpl);
    if (!instance) throw new Error("não encontrei a instância na Evolution. Confira EVOLUTION_INSTANCE no .env.");
    const url = `${e.EVOLUTION_API_URL.replace(/\/$/, "")}/chat/findMessages/${encodeURIComponent(instance)}`;
    const fetchPage = async (page: number, remoteJid?: string) => {
      const res = await fetchImpl(url, {
        method: "POST",
        headers: { "Content-Type": "application/json", apikey: e.EVOLUTION_API_KEY! },
        body: JSON.stringify({ where: { key: remoteJid ? { remoteJid } : {} }, page, offset: PAGE_SIZE }),
        signal: AbortSignal.timeout(20_000),
      });
      if (!res.ok) throw new Error(`a Evolution respondeu HTTP ${res.status} ao ler as mensagens. ${(await res.text().catch(() => "")).replace(/\s+/g, " ").slice(0, 200)}`);
      const records = parseRecords(await res.json().catch(() => null));
      if (!records) throw new Error("resposta inesperada da Evolution ao ler as mensagens.");
      return records;
    };

    const since = prev?.cursor ? Math.max(prev.cursor - OVERLAP_MS, now - MAX_BACKLOG_MS) : now - FIRST_RUN_MS;
    /** Lê da mais nova para a mais antiga até passar de `since` */
    const readSince = async (remoteJid?: string) => {
      const out: Array<Record<string, unknown>> = [];
      for (let page = 1; page <= MAX_PAGES; page++) {
        const records = await fetchPage(page, remoteJid);
        out.push(...records);
        if (records.length !== PAGE_SIZE || records.some((r) => timeOf(r) < since)) break;
      }
      return out;
    };
    let records = await readSince();
    if (!records.length) {
      // Algumas versões só devolvem mensagens quando a conversa é informada
      const groups = await prisma.whatsappGroup.findMany({ where: { monitored: true }, select: { jid: true }, take: MAX_GROUPS });
      for (const g of groups) records = records.concat(await readSince(g.jid));
    }

    const seen = new Map(prev?.seen ?? []);
    const fresh = records.filter((r) => timeOf(r) >= since && jidOf(r).endsWith("@g.us")).sort((a, b) => timeOf(a) - timeOf(b));
    let stored = 0;
    let failed = 0;
    for (const r of fresh) {
      // Uma mensagem problemática não impede as outras; ela é tentada de novo enquanto estiver na janela
      try {
        const parsed = parseEvolutionPayload({ event: "messages.upsert", instance, data: r });
        if (!parsed.ok) throw new Error(parsed.reason);
        const todo: ParsedMessage[] = parsed.messages.filter((m) => !seen.has(m.externalId));
        if (!todo.length) continue;
        stored += (await storeInbound(todo)).groupStored.length;
        for (const m of todo) seen.set(m.externalId, timeOf(r));
      } catch (err) {
        failed++;
        console.warn(`[whatsapp] Mensagem não lida: ${(err as Error).message}`);
      }
    }
    const message = !records.length
      ? "A Evolution respondeu, mas não tem nenhuma mensagem guardada. No servidor da Evolution, ligue DATABASE_SAVE_DATA_NEW_MESSAGE=true e reinicie."
      : `${fresh.length} mensagem(ns) de grupo na última janela, ${stored} nova(s) gravada(s)${failed ? `, ${failed} com erro` : ""}.`;
    await saveState({ cursor: now, seen: [...seen].filter(([, t]) => t >= now - OVERLAP_MS), lastAt: now, ok: records.length > 0, message });
    return { ok: records.length > 0, stored, message };
  } catch (err) {
    // O cursor não avança: a próxima rodada retoma do mesmo ponto
    const message = `Falha: ${(err as Error).message}`.slice(0, 400);
    await saveState({ cursor: prev?.cursor ?? null, seen: prev?.seen ?? [], lastAt: now, ok: false, message }).catch(() => undefined);
    return { ok: false, stored: 0, message };
  }
}
