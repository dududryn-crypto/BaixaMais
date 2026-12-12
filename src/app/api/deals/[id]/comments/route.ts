import { NextResponse } from "next/server";
import { guardPublicMutation, ID_RE, readJson } from "@/lib/security/api";
import { readVisitor, withVisitorCookie } from "@/lib/security/visitor";
import { rateLimit } from "@/lib/security/rate-limit";
import { commentInputSchema, createComment } from "@/services/community/community";

export const dynamic = "force-dynamic";

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const blocked = await guardPublicMutation(req, "comment-ip", 10, 600);
  if (blocked) return blocked;
  const { id } = await params;
  if (!ID_RE.test(id)) return NextResponse.json({ error: "Oferta inválida." }, { status: 400 });
  const visitor = readVisitor(req);
  const perSession = await rateLimit(`comment-sid:${visitor.hash}`, 5, 600);
  if (!perSession.allowed) return NextResponse.json({ error: "Você comentou muitas vezes seguidas. Aguarde alguns minutos." }, { status: 429 });

  let raw: unknown;
  try {
    raw = await readJson(req, 5000);
  } catch {
    return NextResponse.json({ error: "Requisição inválida." }, { status: 400 });
  }
  const parsed = commentInputSchema.safeParse(raw);
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Comentário inválido." }, { status: 400 });
  // Campo-isca preenchido: finge sucesso, não grava
  if (parsed.data.website) return NextResponse.json({ status: "PENDING" });
  try {
    const r = await createComment(id, visitor.hash, parsed.data);
    return withVisitorCookie(NextResponse.json(r), visitor);
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 400 });
  }
}
