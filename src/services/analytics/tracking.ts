import { prisma } from "@/lib/db/prisma";
import { referrerOrigin } from "@/lib/security/sanitize";
import { rateLimit } from "@/lib/security/rate-limit";

/**
 * Registro de eventos sem dados pessoais:
 * - sem IP, sem user-agent completo, sem e-mail;
 * - sessão = identificador aleatório de primeira parte (cookie), sem vínculo com pessoa;
 * - referrer reduzido ao domínio.
 */

const BOT_UA = /(bot|crawler|spider|slurp|preview|facebookexternalhit|whatsapp|curl|wget|python-requests|headless)/i;

export function isProbablyBot(userAgent: string | null): boolean {
  return !userAgent || BOT_UA.test(userAgent);
}

export function normalizeSource(source: string | null | undefined, referrer: string | null): string {
  if (source && /^[a-z0-9_-]{1,40}$/i.test(source)) return source.toLowerCase();
  const host = referrerOrigin(referrer);
  if (!host) return "direto";
  if (/google\./.test(host)) return "google";
  if (/(facebook|instagram)\./.test(host)) return "meta";
  if (/(t\.co|twitter|x\.com)/.test(host)) return "x";
  if (/whatsapp/.test(host)) return "whatsapp";
  if (/telegram|t\.me/.test(host)) return "telegram";
  return "outro";
}

export interface TrackInput {
  dealId: string;
  sessionId: string;
  source?: string | null;
  referrer?: string | null;
  userAgent: string | null;
  /** host do próprio site — referrers internos não contam como origem externa */
  selfHost?: string | null;
}

export async function recordPageView(input: TrackInput): Promise<boolean> {
  if (isProbablyBot(input.userAgent)) return false;
  // Deduplicação: 1 visualização por sessão/oferta a cada 30 minutos
  const dedupe = await rateLimit(`pv:${input.dealId}:${input.sessionId}`, 1, 30 * 60);
  if (!dedupe.allowed) return false;
  const refHost = referrerOrigin(input.referrer);
  const internal = refHost && input.selfHost && refHost === input.selfHost;
  const exists = await prisma.deal.findUnique({ where: { id: input.dealId }, select: { id: true } });
  if (!exists) return false;
  await prisma.$transaction([
    prisma.pageView.create({
      data: {
        dealId: input.dealId,
        sessionIdentifier: input.sessionId,
        source: internal ? "interno" : normalizeSource(input.source, input.referrer ?? null),
        referrer: internal ? null : refHost,
      },
    }),
    prisma.deal.update({ where: { id: input.dealId }, data: { viewCount: { increment: 1 } } }),
  ]);
  return true;
}

export async function recordClick(input: TrackInput): Promise<boolean> {
  if (isProbablyBot(input.userAgent)) return false;
  // Evita inflar cliques: no máximo 3 por sessão/oferta a cada 10 minutos
  const dedupe = await rateLimit(`ck:${input.dealId}:${input.sessionId}`, 3, 10 * 60);
  if (!dedupe.allowed) return false;
  const refHost = referrerOrigin(input.referrer);
  const internal = refHost && input.selfHost && refHost === input.selfHost;
  const exists = await prisma.deal.findUnique({ where: { id: input.dealId }, select: { id: true } });
  if (!exists) return false;
  await prisma.$transaction([
    prisma.clickEvent.create({
      data: {
        dealId: input.dealId,
        sessionIdentifier: input.sessionId,
        source: input.source && /^[a-z0-9_-]{1,40}$/i.test(input.source) ? input.source : internal ? "interno" : normalizeSource(null, input.referrer ?? null),
        referrer: internal ? null : refHost,
      },
    }),
    prisma.deal.update({ where: { id: input.dealId }, data: { clickCount: { increment: 1 } } }),
  ]);
  return true;
}
