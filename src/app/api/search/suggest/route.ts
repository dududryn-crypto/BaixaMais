import { NextResponse } from "next/server";
import { searchSuggestions } from "@/services/products/feed";
import { clientKey } from "@/lib/security/request";
import { rateLimit } from "@/lib/security/rate-limit";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const rl = await rateLimit(`suggest:${await clientKey()}`, 90, 60);
  if (!rl.allowed) return NextResponse.json({ deals: [], categories: [], tags: [] }, { status: 429 });
  const q = new URL(req.url).searchParams.get("q") ?? "";
  return NextResponse.json(await searchSuggestions(q), { headers: { "Cache-Control": "no-store" } });
}
