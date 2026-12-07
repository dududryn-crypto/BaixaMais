import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db/prisma";
import { guardPublicMutation, readJson } from "@/lib/security/api";

export const dynamic = "force-dynamic";
const body = z.object({ bannerId: z.string().regex(/^[a-z0-9]{10,40}$/) });

/** Conta cliques em banners (mesma origem e limite por IP; não guarda dados pessoais). */
export async function POST(req: Request) {
  const blocked = await guardPublicMutation(req, "banner-click", 60, 60);
  if (blocked) return blocked;
  let parsed;
  try {
    parsed = body.safeParse(await readJson(req, 200));
  } catch {
    return NextResponse.json({ ok: false }, { status: 400 });
  }
  if (!parsed.success) return NextResponse.json({ ok: false }, { status: 400 });
  await prisma.banner.updateMany({ where: { id: parsed.data.bannerId, active: true }, data: { clickCount: { increment: 1 } } });
  return NextResponse.json({ ok: true });
}
