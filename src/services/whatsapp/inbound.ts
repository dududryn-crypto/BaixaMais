import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";
import { audit } from "@/services/audit/audit";
import { getSettings } from "@/services/settings/settings";
import { jidNumber, senderAllowed, type ParsedMessage } from "./evolution";
import { processPendingGroupMessages, reprocessGroupMessage, storeGroupMessage } from "./capture";

/**
 * Entrada de mensagens do WhatsApp. Grupos monitorados e links enviados por números
 * autorizados vão para a Central de Ofertas, onde a equipe confere e cadastra manualmente.
 */
export async function storeInbound(messages: ParsedMessage[]): Promise<{ groupStored: string[]; ignored: number }> {
  const s = await getSettings();
  const groupStored: string[] = [];
  let ignored = 0;
  for (const m of messages) {
    if (m.isGroup && !m.fromMe) {
      const g = await storeGroupMessage(m, s["whatsapp.autoMonitorGroups"], s["whatsapp.captureMaxAgeMinutes"]);
      if (g.monitored) {
        if (g.id) groupStored.push(g.id);
        continue;
      }
    }
    // "Só grupos": conversas individuais e grupos não monitorados não são gravados.
    // Remetentes não autorizados e mensagens sem link também não (privacidade).
    if (s["whatsapp.groupsOnly"] || !m.urls.length || !senderAllowed(m, s["whatsapp.allowedSenders"], s["whatsapp.acceptFromMe"])) {
      ignored++;
      continue;
    }
    try {
      const row = await prisma.inboundMessage.create({
        data: {
          externalId: m.externalId,
          instance: m.instance,
          sender: jidNumber(m.sender),
          senderName: m.senderName,
          text: m.text.slice(0, 4000),
          urls: m.urls,
          status: "RECEIVED",
          // "group" = processada pela Central de Ofertas
          kind: "group",
          isGroup: m.isGroup,
          chatJid: m.chat,
          receivedAt: m.sentAt ?? new Date(),
          result: { chat: m.chat, isGroup: m.isGroup },
        },
      });
      groupStored.push(row.id);
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") continue; // já recebida
      throw e;
    }
  }
  return { groupStored, ignored };
}

/** Processa mensagens pendentes (usado pelos workers e pelo monitor sem Redis). */
export async function processPendingInbound(limit = 10) {
  // Mensagens diretas que esperavam a importação automática antiga seguem para a Central
  await prisma.inboundMessage.updateMany({ where: { kind: "direct", status: "RECEIVED" }, data: { kind: "group" } });
  return processPendingGroupMessages(Math.max(limit, 20)).catch(async (e) => {
    await audit("WHATSAPP", "ERROR", `Central: falha ao retomar mensagens: ${(e as Error).message}`);
    return { pending: 0, processed: 0 };
  });
}

/** Reprocessamento manual pelo painel. */
export async function reprocessInbound(id: string, actorId: string) {
  await prisma.inboundMessage.update({ where: { id }, data: { kind: "group" } });
  return reprocessGroupMessage(id, actorId);
}
