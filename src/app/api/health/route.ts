import { NextResponse } from "next/server";
import { prisma } from "@/lib/db/prisma";
import { redisIsUp } from "@/lib/queue/redis";

export const dynamic = "force-dynamic";

/** Health check para Nginx/PM2/monitoramento. Não expõe detalhes internos. */
export async function GET() {
  const started = Date.now();
  let db = false;
  try {
    await prisma.$queryRaw`SELECT 1`;
    db = true;
  } catch {
    db = false;
  }
  const redis = await redisIsUp(1000);
  const ok = db; // Redis fora degrada filas/rate limit, mas o site continua servindo
  return NextResponse.json(
    { status: ok ? (redis ? "ok" : "degraded") : "error", db, redis, latencyMs: Date.now() - started, time: new Date().toISOString() },
    { status: ok ? 200 : 503, headers: { "Cache-Control": "no-store" } },
  );
}
