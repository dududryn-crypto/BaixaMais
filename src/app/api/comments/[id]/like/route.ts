import { NextResponse } from "next/server";
import { guardPublicMutation, ID_RE } from "@/lib/security/api";
import { readVisitor, withVisitorCookie } from "@/lib/security/visitor";
import { toggleCommentLike } from "@/services/community/community";

export const dynamic = "force-dynamic";

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const blocked = await guardPublicMutation(req, "comment-like", 60, 60);
  if (blocked) return blocked;
  const { id } = await params;
  if (!ID_RE.test(id)) return NextResponse.json({ error: "Comentário inválido." }, { status: 400 });
  const visitor = readVisitor(req);
  try {
    return withVisitorCookie(NextResponse.json(await toggleCommentLike(id, visitor.hash)), visitor);
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 404 });
  }
}
