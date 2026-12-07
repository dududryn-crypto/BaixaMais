import { z } from "zod";
import { prisma } from "@/lib/db/prisma";
import { sanitizeMultiline, sanitizeText } from "@/lib/security/sanitize";
import { getSettings } from "@/services/settings/settings";
import { audit } from "@/services/audit/audit";
import { liveDealWhere } from "@/services/products/deals";
import type { PublicComment } from "./types";

export type { PublicComment };

// ---------------------------------------------------------------------------
// Reações (gostei / não gostei) — uma por sessão anônima, alternável
// ---------------------------------------------------------------------------

export type ReactionResult = { likes: number; dislikes: number; mine: -1 | 0 | 1 };

/** Mesmo voto de novo = remove; voto oposto = troca. Contadores atualizados na mesma transação. */
export async function reactToDeal(dealId: string, sessionHash: string, value: 1 | -1): Promise<ReactionResult> {
  return prisma.$transaction(async (tx) => {
    const deal = await tx.deal.findFirst({ where: { AND: [{ id: dealId }, liveDealWhere()] }, select: { id: true } });
    if (!deal) throw new Error("Oferta indisponível para reações.");
    const prev = await tx.dealReaction.findUnique({ where: { dealId_sessionHash: { dealId, sessionHash } } });
    let mine: -1 | 0 | 1 = value;
    const inc = { likeCount: 0, dislikeCount: 0 };
    if (prev && prev.value === value) {
      await tx.dealReaction.delete({ where: { dealId_sessionHash: { dealId, sessionHash } } });
      if (value === 1) inc.likeCount = -1;
      else inc.dislikeCount = -1;
      mine = 0;
    } else if (prev) {
      await tx.dealReaction.update({ where: { dealId_sessionHash: { dealId, sessionHash } }, data: { value } });
      inc.likeCount = value === 1 ? 1 : -1;
      inc.dislikeCount = value === 1 ? -1 : 1;
    } else {
      await tx.dealReaction.create({ data: { dealId, sessionHash, value } });
      if (value === 1) inc.likeCount = 1;
      else inc.dislikeCount = 1;
    }
    const d = await tx.deal.update({
      where: { id: dealId },
      data: { likeCount: { increment: inc.likeCount }, dislikeCount: { increment: inc.dislikeCount } },
      select: { likeCount: true, dislikeCount: true },
    });
    return { likes: Math.max(0, d.likeCount), dislikes: Math.max(0, d.dislikeCount), mine };
  });
}

export async function myReaction(dealId: string, sessionHash: string | null): Promise<-1 | 0 | 1> {
  if (!sessionHash) return 0;
  const r = await prisma.dealReaction.findUnique({ where: { dealId_sessionHash: { dealId, sessionHash } }, select: { value: true } });
  return r ? (r.value > 0 ? 1 : -1) : 0;
}

// ---------------------------------------------------------------------------
// Comentários (moderados por padrão)
// ---------------------------------------------------------------------------

const LINKISH = /(https?:\/\/|www\.|\b[a-z0-9-]+\.(com|net|org|br|xyz|io|ly)\b)/i;

export const commentInputSchema = z.object({
  authorName: z.string().trim().min(2, "Informe um apelido (2 a 40 caracteres)").max(40, "Apelido muito longo"),
  body: z.string().trim().min(3, "Escreva pelo menos 3 caracteres").max(1000, "Máximo de 1.000 caracteres"),
  parentId: z.string().regex(/^[a-z0-9]{10,40}$/).optional().nullable(),
  /** Campo-isca: humanos não preenchem */
  website: z.string().max(0).optional().default(""),
});

export function normalizeComment(input: z.infer<typeof commentInputSchema>) {
  const authorName = sanitizeText(input.authorName, 40).replace(/[<>@]/g, "");
  const body = sanitizeMultiline(input.body, 1000);
  return { authorName, body, hasLink: LINKISH.test(body) };
}

export async function createComment(dealId: string, sessionHash: string, input: z.infer<typeof commentInputSchema>) {
  const s = await getSettings();
  if (!s["community.enabled"]) throw new Error("Comentários estão desativados.");
  const deal = await prisma.deal.findFirst({ where: { id: dealId, publishedAt: { not: null }, status: { in: ["PUBLISHED", "SCHEDULED", "PAUSED"] } }, select: { id: true } });
  if (!deal) throw new Error("Oferta não encontrada.");
  if (input.parentId) {
    const parent = await prisma.comment.findFirst({ where: { id: input.parentId, dealId, status: "APPROVED", parentId: null }, select: { id: true } });
    if (!parent) throw new Error("Comentário de origem não encontrado.");
  }
  const { authorName, body, hasLink } = normalizeComment(input);
  // Links sempre passam por moderação, mesmo no modo pós-moderação
  const status = s["community.moderation"] === "POST" && !hasLink ? "APPROVED" : "PENDING";
  const c = await prisma.$transaction(async (tx) => {
    const created = await tx.comment.create({
      data: { dealId, parentId: input.parentId ?? null, authorName, body, status, sessionHash, moderatedAt: status === "APPROVED" ? new Date() : null },
    });
    if (status === "APPROVED") await tx.deal.update({ where: { id: dealId }, data: { commentCount: { increment: 1 } } });
    return created;
  });
  return { id: c.id, status };
}

export async function listComments(dealId: string, sessionHash: string | null): Promise<PublicComment[]> {
  const rows = await prisma.comment.findMany({
    where: { dealId, status: "APPROVED" },
    orderBy: { createdAt: "asc" },
    take: 300,
    select: { id: true, parentId: true, authorName: true, body: true, isStaff: true, likeCount: true, createdAt: true },
  });
  const liked = sessionHash
    ? new Set((await prisma.commentLike.findMany({ where: { sessionHash, commentId: { in: rows.map((r) => r.id) } }, select: { commentId: true } })).map((l) => l.commentId))
    : new Set<string>();
  const map = (r: (typeof rows)[number]): PublicComment => ({
    id: r.id,
    authorName: r.authorName,
    body: r.body,
    isStaff: r.isStaff,
    likeCount: r.likeCount,
    createdAt: r.createdAt.toISOString(),
    likedByMe: liked.has(r.id),
    replies: [],
  });
  const top = rows.filter((r) => !r.parentId).map(map);
  const byId = new Map<string, PublicComment>(top.map((t) => [t.id, t]));
  for (const r of rows) if (r.parentId) byId.get(r.parentId)?.replies.push(map(r));
  return top.reverse(); // mais recentes primeiro; respostas em ordem cronológica
}

export async function toggleCommentLike(commentId: string, sessionHash: string): Promise<{ likes: number; liked: boolean }> {
  return prisma.$transaction(async (tx) => {
    const c = await tx.comment.findFirst({ where: { id: commentId, status: "APPROVED" }, select: { id: true } });
    if (!c) throw new Error("Comentário não encontrado.");
    const prev = await tx.commentLike.findUnique({ where: { commentId_sessionHash: { commentId, sessionHash } } });
    if (prev) await tx.commentLike.delete({ where: { commentId_sessionHash: { commentId, sessionHash } } });
    else await tx.commentLike.create({ data: { commentId, sessionHash } });
    const u = await tx.comment.update({ where: { id: commentId }, data: { likeCount: { increment: prev ? -1 : 1 } }, select: { likeCount: true } });
    return { likes: Math.max(0, u.likeCount), liked: !prev };
  });
}

/** Moderação (painel). Mantém commentCount coerente. */
export async function moderateComment(id: string, status: "APPROVED" | "REJECTED", actor: string) {
  const c = await prisma.comment.findUniqueOrThrow({ where: { id }, select: { status: true, dealId: true } });
  if (c.status === status) return;
  const delta = (status === "APPROVED" ? 1 : 0) - (c.status === "APPROVED" ? 1 : 0);
  await prisma.$transaction([
    prisma.comment.update({ where: { id }, data: { status, moderatedAt: new Date() } }),
    ...(delta ? [prisma.deal.update({ where: { id: c.dealId }, data: { commentCount: { increment: delta } } })] : []),
  ]);
  await audit("STATUS_CHANGE", "INFO", `Comentário ${status === "APPROVED" ? "aprovado" : "rejeitado"}.`, { dealId: c.dealId, context: { commentId: id, actor } });
}

export async function staffReply(dealId: string, parentId: string | null, body: string, authorName: string) {
  const clean = sanitizeMultiline(body, 1000);
  if (clean.length < 2) throw new Error("Resposta vazia.");
  await prisma.$transaction([
    prisma.comment.create({ data: { dealId, parentId, body: clean, authorName: sanitizeText(authorName, 40) || "Equipe", isStaff: true, status: "APPROVED", moderatedAt: new Date() } }),
    prisma.deal.update({ where: { id: dealId }, data: { commentCount: { increment: 1 } } }),
  ]);
}
