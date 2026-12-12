import { headers } from "next/headers";
import { hmac } from "./crypto";

/**
 * IP do cliente. Em produção o Nginx deste projeto define X-Real-IP com $remote_addr
 * (sobrescrevendo qualquer valor enviado pelo cliente), então ele é confiável aqui.
 */
export async function clientIp(): Promise<string> {
  const h = await headers();
  return h.get("x-real-ip") || h.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
}

/** Chave anônima por IP para rate limit — o IP em si nunca é persistido. */
export async function clientKey(): Promise<string> {
  return hmac(await clientIp(), "ip-key").slice(0, 32);
}

/**
 * Verificação de origem para Route Handlers que mudam estado (CSRF).
 * Server Actions do Next já comparam Origin x Host automaticamente.
 */
export function isSameOrigin(req: Request): boolean {
  const origin = req.headers.get("origin");
  const host = req.headers.get("x-forwarded-host") || req.headers.get("host");
  if (!origin || !host) return false;
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}
