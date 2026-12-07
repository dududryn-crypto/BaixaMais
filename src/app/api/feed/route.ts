import { NextResponse } from "next/server";
import { getFeed, parseFeedParams } from "@/services/products/feed";
import { clientKey } from "@/lib/security/request";
import { rateLimit } from "@/lib/security/rate-limit";

export const dynamic = "force-dynamic";

/** Página seguinte do feed (botão "Carregar mais"); mesmos filtros da URL. */
export async function GET(req: Request) {
  const rl = await rateLimit(`feed:${await clientKey()}`, 120, 60);
  if (!rl.allowed) return NextResponse.json({ error: "Muitas requisições." }, { status: 429 });
  const sp = Object.fromEntries(new URL(req.url).searchParams.entries());
  const page = await getFeed(parseFeedParams(sp));
  return NextResponse.json(page, { headers: { "Cache-Control": "no-store" } });
}
