import { timingSafeEqual, createHash } from "node:crypto";
import { z } from "zod";
import { sanitizeMultiline } from "@/lib/security/sanitize";
import { extractUrls } from "@/services/affiliate/url-tools";

/**
 * Evolution API (WhatsApp) — leitura do webhook MESSAGES_UPSERT.
 * Formato (v2): { event: "messages.upsert", instance, data: { key: { id, remoteJid, fromMe, participant? },
 * pushName, message: { conversation | extendedTextMessage.text | imageMessage.caption | videoMessage.caption } } }
 * Tudo que chega aqui é tratado como não confiável.
 */

/** A miniatura chega em base64 ou como bytes serializados ({ "0": 255, ... } / { type: "Buffer", data: [...] }) */
const thumbnailSchema = z.unknown().transform((v): string | undefined => {
  if (typeof v === "string") return v.length <= 200_000 ? v : undefined;
  if (!v || typeof v !== "object") return undefined;
  const data = (v as { data?: unknown }).data;
  const bytes = Array.isArray(v) ? v : Array.isArray(data) ? data : Object.values(v);
  return bytes.length > 0 && bytes.length <= 150_000 && bytes.every((b) => typeof b === "number") ? Buffer.from(bytes as number[]).toString("base64") : undefined;
});

const messageSchema = z
  .object({
    conversation: z.string().max(20000).nullish(),
    extendedTextMessage: z.object({ text: z.string().max(20000).nullish() }).loose().nullish(),
    imageMessage: z.object({ caption: z.string().max(20000).nullish(), mimetype: z.string().max(100).nullish(), jpegThumbnail: thumbnailSchema.optional() }).loose().nullish(),
    /** Conteúdo da mídia em base64 (quando a opção "webhook base64" está ligada na Evolution) */
    base64: z.string().max(8_000_000).optional(),
    videoMessage: z.object({ caption: z.string().max(20000).nullish() }).loose().nullish(),
  })
  .loose();

const dataSchema = z
  .object({
    key: z.object({ id: z.string().min(1).max(200), remoteJid: z.string().max(200), fromMe: z.boolean().nullish(), participant: z.string().max(200).nullish() }).loose(),
    pushName: z.string().max(200).nullish(),
    message: messageSchema.nullish(),
    messageTimestamp: z.union([z.number(), z.string()]).optional(),
  })
  .loose();

const payloadSchema = z
  .object({
    event: z.string().max(60),
    instance: z.string().max(120).optional(),
    data: z.unknown(),
  })
  .loose();

const groupInfoSchema = z.object({ id: z.string().max(200), subject: z.string().max(300).nullish() }).loose();

export interface ParsedMessage {
  externalId: string;
  instance: string | null;
  chat: string;
  sender: string;
  senderName: string | null;
  fromMe: boolean;
  isGroup: boolean;
  text: string;
  urls: string[];
  /** Horário de envio informado pelo WhatsApp */
  sentAt: Date | null;
  /** Imagem anexada (base64 completo ou miniatura), quando a Evolution envia */
  image: { base64: string; mimetype: string; thumbnail: boolean } | null;
}

export interface ParsedGroupInfo {
  jid: string;
  name: string | null;
}

/** Normaliza o evento: aceita "messages.upsert" e "MESSAGES_UPSERT". */
export function isMessageUpsert(event: string) {
  return event.toLowerCase().replace(/[_.-]/g, "") === "messagesupsert";
}

export function isGroupsEvent(event: string) {
  const e = event.toLowerCase().replace(/[_.-]/g, "");
  return e === "groupsupsert" || e === "groupupdate" || e === "groupsupdate";
}

export function parseEvolutionPayload(
  raw: unknown,
): { ok: true; messages: ParsedMessage[]; groups: ParsedGroupInfo[] } | { ok: false; reason: string } {
  const p = payloadSchema.safeParse(raw);
  if (!p.success) return { ok: false, reason: "payload fora do formato da Evolution API" };
  // Eventos de grupos: só atualizam nome/existência dos grupos
  if (isGroupsEvent(p.data.event)) {
    const arr = Array.isArray(p.data.data) ? p.data.data : [p.data.data];
    const groups: ParsedGroupInfo[] = [];
    for (const g of arr.slice(0, 200)) {
      const r = groupInfoSchema.safeParse(g);
      if (r.success && r.data.id.endsWith("@g.us")) groups.push({ jid: r.data.id, name: r.data.subject ? sanitizeMultiline(r.data.subject, 120) : null });
    }
    return { ok: true, messages: [], groups };
  }
  if (!isMessageUpsert(p.data.event)) return { ok: true, messages: [], groups: [] };
  const dataParsed = z.union([dataSchema, z.array(dataSchema)]).safeParse(p.data.data);
  if (!dataParsed.success) return { ok: false, reason: "mensagem fora do formato da Evolution API" };
  const items = Array.isArray(dataParsed.data) ? dataParsed.data : [dataParsed.data];
  const out: ParsedMessage[] = [];
  for (const d of items.slice(0, 20)) {
    const m: z.infer<typeof messageSchema> = d.message ?? {};
    const text = m.conversation ?? m.extendedTextMessage?.text ?? m.imageMessage?.caption ?? m.videoMessage?.caption ?? "";
    const chat = d.key.remoteJid;
    const isGroup = chat.endsWith("@g.us");
    const sender = isGroup ? d.key.participant ?? chat : chat;
    const clean = sanitizeMultiline(text, 4000);
    const ts = Number(d.messageTimestamp);
    let image: ParsedMessage["image"] = null;
    if (m.imageMessage) {
      const mt = (m.imageMessage.mimetype ?? "image/jpeg").split(";")[0]!.trim().toLowerCase();
      if (m.base64 && /^image\/(jpeg|png|webp)$/.test(mt)) image = { base64: m.base64.replace(/^data:[^,]+,/, ""), mimetype: mt, thumbnail: false };
      else if (m.imageMessage.jpegThumbnail) image = { base64: m.imageMessage.jpegThumbnail, mimetype: "image/jpeg", thumbnail: true };
    }
    out.push({
      externalId: `${p.data.instance ?? "default"}:${d.key.id}`.slice(0, 250),
      instance: p.data.instance ?? null,
      chat,
      sender,
      senderName: d.pushName ? sanitizeMultiline(d.pushName, 80) : null,
      fromMe: Boolean(d.key.fromMe),
      isGroup,
      text: clean,
      urls: extractUrls(clean, 5),
      sentAt: Number.isFinite(ts) && ts > 1_000_000_000 ? new Date(ts * 1000) : null,
      image,
    });
  }
  return { ok: true, messages: out, groups: [] };
}

/** "5511999999999@s.whatsapp.net" -> "5511999999999"; mantém JIDs de grupo inteiros. */
export function jidNumber(jid: string): string {
  return jid.endsWith("@g.us") ? jid : jid.split("@")[0]!.split(":")[0]!;
}

export function senderAllowed(m: Pick<ParsedMessage, "sender" | "chat" | "fromMe">, allowed: string[], acceptFromMe: boolean): boolean {
  if (m.fromMe) return acceptFromMe;
  const list = allowed.map((a) => a.trim()).filter(Boolean);
  if (list.length === 0) return false;
  const candidates = [jidNumber(m.sender), m.sender, m.chat, jidNumber(m.chat)];
  return list.some((a) => candidates.includes(a) || candidates.includes(a.replace(/\D/g, "")));
}

/** Comparação em tempo constante do token do webhook. */
export function tokenMatches(received: string | null | undefined, expected: string | undefined): boolean {
  if (!received || !expected) return false;
  const a = createHash("sha256").update(received).digest();
  const b = createHash("sha256").update(expected).digest();
  return timingSafeEqual(a, b);
}
