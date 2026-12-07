import { NextResponse } from "next/server";
import { z } from "zod";
import { guardPublicMutation, ID_RE, readJson } from "@/lib/security/api";
import { readVisitor, withVisitorCookie } from "@/lib/security/visitor";
import { reactToDeal } from "@/services/community/community";

export const dynamic = "force-dynamic";
const body = z.object({ value: z.union([z.literal(1), z.literal(-1)]) });

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const blocked = await guardPublicMutation(req, "react", 30, 60);
  if (blocked) return blocked;
  const { id } = await params;
  if (!ID_RE.test(id)) return NextResponse.json({ error: "Oferta inválida." }, { status: 400 });
  let parsed;
  try {
    parsed = body.safeParse(await readJson(req, 200));
  } catch {
    return NextResponse.json({ error: "Requisição inválida." }, { status: 400 });
  }
  if (!parsed.success) return NextResponse.json({ error: "Voto inválido." }, { status: 400 });
  const visitor = readVisitor(req);
  try {
    const r = await reactToDeal(id, visitor.hash, parsed.data.value);
    return withVisitorCookie(NextResponse.json(r), visitor);
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 404 });
  }
}
