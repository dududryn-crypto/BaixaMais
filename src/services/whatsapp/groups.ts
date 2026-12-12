import { z } from "zod";
import { prisma } from "@/lib/db/prisma";
import { env } from "@/lib/env";
import { sanitizeText } from "@/lib/security/sanitize";
import { audit } from "@/services/audit/audit";

/**
 * Grupos do WhatsApp vistos pela Evolution API. Grupos NÃO monitorados só têm contadores
 * (nenhum conteúdo é gravado); grupos monitorados alimentam a Central de Ofertas.
 */

export async function touchGroup(jid: string, instance: string | null, at: Date, monitorNew = false) {
  return prisma.whatsappGroup.upsert({
    where: { jid },
    create: { jid, instance, messageCount: 1, lastMessageAt: at, monitored: monitorNew },
    update: { messageCount: { increment: 1 }, lastMessageAt: at, ...(instance ? { instance } : {}) },
    select: { id: true, monitored: true, name: true },
  });
}

export async function upsertGroupNames(groups: Array<{ jid: string; name: string | null }>, instance: string | null, monitorNew = false) {
  let n = 0;
  for (const g of groups) {
    if (!g.jid.endsWith("@g.us")) continue;
    await prisma.whatsappGroup.upsert({
      where: { jid: g.jid },
      create: { jid: g.jid, name: g.name, instance, monitored: monitorNew },
      update: { ...(g.name ? { name: g.name } : {}), ...(instance ? { instance } : {}) },
    });
    n++;
  }
  return n;
}

const fetchAllSchema = z.array(z.object({ id: z.string(), subject: z.string().nullish(), size: z.number().nullish() }).loose());

/**
 * Busca a lista de grupos da instância na Evolution API (GET /group/fetchAllGroups/{instance}).
 * Exige EVOLUTION_API_URL, EVOLUTION_API_KEY e EVOLUTION_INSTANCE no .env.
 */
export async function syncGroupsFromEvolution(actorId: string, fetchImpl: typeof fetch = fetch): Promise<{ ok: boolean; message: string; count: number }> {
  const e = env();
  if (!e.EVOLUTION_API_URL || !e.EVOLUTION_API_KEY) {
    return { ok: false, count: 0, message: "Defina EVOLUTION_API_URL e EVOLUTION_API_KEY no .env para buscar os grupos. Sem isso, os grupos aparecem aqui conforme mandam mensagens." };
  }
  const { resolveEvolutionInstance } = await import("./evolution-instance");
  const instance = await resolveEvolutionInstance(fetchImpl);
  if (!instance) return { ok: false, count: 0, message: "Não encontrei nenhuma instância na Evolution com essa chave. Confira EVOLUTION_API_URL e EVOLUTION_API_KEY." };
  const url = `${e.EVOLUTION_API_URL.replace(/\/$/, "")}/group/fetchAllGroups/${encodeURIComponent(instance)}?getParticipants=false`;
  let res: Response;
  try {
    res = await fetchImpl(url, { headers: { apikey: e.EVOLUTION_API_KEY }, signal: AbortSignal.timeout(20_000) });
  } catch (err) {
    return { ok: false, count: 0, message: `Não foi possível falar com a Evolution API: ${(err as Error).message}` };
  }
  if (!res.ok) {
    // Mostra o motivo que a própria Evolution deu (ex.: instância inexistente), sem repetir a chave
    const detail = (await res.text().catch(() => "")).replace(/\s+/g, " ").slice(0, 300);
    const hint =
      res.status === 404
        ? `A instância "${instance}" não foi encontrada na Evolution. Confira se ela existe no painel da Evolution.`
        : res.status === 401 || res.status === 403
          ? "A Evolution recusou a chave. Confira EVOLUTION_API_KEY."
          : "Confira a URL, a chave e o nome da instância.";
    return { ok: false, count: 0, message: `A Evolution API respondeu HTTP ${res.status}. ${hint}${detail ? ` Resposta: ${detail}` : ""}` };
  }
  const parsed = fetchAllSchema.safeParse(await res.json().catch(() => null));
  if (!parsed.success) return { ok: false, count: 0, message: "Resposta inesperada da Evolution API ao listar grupos." };
  const { getSettings } = await import("@/services/settings/settings");
  const count = await upsertGroupNames(
    parsed.data.filter((g) => g.id.endsWith("@g.us")).map((g) => ({ jid: g.id, name: g.subject ? sanitizeText(g.subject, 120) : null })),
    instance,
    (await getSettings())["whatsapp.autoMonitorGroups"],
  );
  await audit("WHATSAPP", "INFO", `Grupos sincronizados da Evolution API: ${count}.`, { context: { actor: actorId } });
  return { ok: true, count, message: `${count} grupo(s) sincronizado(s) da instância "${instance}".` };
}

export async function setGroupsMonitored(ids: string[], monitored: boolean, actorId: string) {
  const r = await prisma.whatsappGroup.updateMany({ where: { id: { in: ids } }, data: { monitored } });
  await audit("WHATSAPP", "INFO", `${r.count} grupo(s) ${monitored ? "passaram a ser monitorados" : "deixaram de ser monitorados"}.`, { context: { actor: actorId, ids } });
  return r.count;
}

export async function listGroups() {
  return prisma.whatsappGroup.findMany({ orderBy: [{ monitored: "desc" }, { lastMessageAt: { sort: "desc", nulls: "last" } }, { name: "asc" }] });
}
