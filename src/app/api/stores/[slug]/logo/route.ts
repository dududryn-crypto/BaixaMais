import { NextResponse } from "next/server";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { prisma } from "@/lib/db/prisma";

export const dynamic = "force-dynamic";

/**
 * Logo da loja: o enviado em Admin → Lojas; senão, public/images/lojas/<slug>.png; senão 404
 * (o site então mostra o selo colorido com o nome da loja).
 */
export async function GET(req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  if (!/^[a-z0-9-]{2,60}$/.test(slug)) return new NextResponse(null, { status: 404 });
  const store = await prisma.store.findUnique({ where: { slug }, select: { logoUrl: true } }).catch(() => null);
  let target: string | null = null;
  if (store?.logoUrl && (store.logoUrl.startsWith("/media/") || store.logoUrl.startsWith("https://"))) target = store.logoUrl;
  else if (existsSync(join(process.cwd(), "public", "images", "lojas", `${slug}.png`))) target = `/images/lojas/${slug}.png`;
  if (!target) return new NextResponse(null, { status: 404, headers: { "Cache-Control": "public, max-age=60" } });
  const res = NextResponse.redirect(new URL(target, req.url), 302);
  res.headers.set("Cache-Control", "public, max-age=60");
  return res;
}
