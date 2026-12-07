import { NextResponse } from "next/server";
import { z } from "zod";
import { guardPublicMutation, readJson } from "@/lib/security/api";
import { readVisitor, withVisitorCookie } from "@/lib/security/visitor";
import { rateStore } from "@/services/stores/stores";

export const dynamic = "force-dynamic";
const body = z.object({ stars: z.number().int().min(1).max(5) });

export async function POST(req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const blocked = await guardPublicMutation(req, "store-rating", 10, 60);
  if (blocked) return blocked;
  const { slug } = await params;
  if (!/^[a-z0-9-]{2,60}$/.test(slug)) return NextResponse.json({ error: "Loja inválida." }, { status: 400 });
  let parsed;
  try {
    parsed = body.safeParse(await readJson(req, 200));
  } catch {
    return NextResponse.json({ error: "Requisição inválida." }, { status: 400 });
  }
  if (!parsed.success) return NextResponse.json({ error: "Avaliação inválida." }, { status: 400 });
  const visitor = readVisitor(req);
  try {
    const r = await rateStore(slug, visitor.hash, parsed.data.stars);
    return withVisitorCookie(NextResponse.json(r), visitor);
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 404 });
  }
}
