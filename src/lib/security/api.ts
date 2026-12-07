import { NextResponse } from "next/server";
import { clientKey, isSameOrigin } from "./request";
import { rateLimit } from "./rate-limit";

/** Lê JSON com limite de tamanho. */
export async function readJson(req: Request, maxBytes = 4000): Promise<unknown> {
  const text = await req.text();
  if (text.length > maxBytes) throw new Error("payload");
  return JSON.parse(text);
}

/** Proteções comuns das rotas públicas que alteram dados: mesma origem (CSRF) e limite por IP anônimo. */
export async function guardPublicMutation(req: Request, bucket: string, limit: number, windowSeconds: number) {
  if (!isSameOrigin(req)) return NextResponse.json({ error: "Origem não permitida." }, { status: 403 });
  const rl = await rateLimit(`${bucket}:${await clientKey()}`, limit, windowSeconds);
  if (!rl.allowed) return NextResponse.json({ error: "Muitas ações seguidas. Tente de novo em instantes." }, { status: 429 });
  return null;
}

export const ID_RE = /^[a-z0-9]{10,40}$/;
