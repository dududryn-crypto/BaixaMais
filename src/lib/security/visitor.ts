import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { hmac, randomToken } from "./crypto";

/**
 * Sessão anônima do visitante (cookie fs_sid, o mesmo do analytics).
 * Usada para impedir votos repetidos e limitar abuso em comentários.
 * Guardamos só um HMAC do identificador — nada que identifique a pessoa.
 */
export const SID_COOKIE = "fs_sid";

/** Requisição chegou por https? (cookies Secure são recusados pelo navegador em http) */
export function requestIsHttps(req: Request): boolean {
  const proto = req.headers.get("x-forwarded-proto")?.split(",")[0]?.trim();
  if (proto) return proto === "https";
  try {
    return new URL(req.url).protocol === "https:";
  } catch {
    return false;
  }
}

export function readVisitor(req: Request): { sid: string; isNew: boolean; hash: string; secure: boolean } {
  const cookie = req.headers.get("cookie") ?? "";
  const existing = /(?:^|;\s*)fs_sid=([A-Za-z0-9_-]{16,64})/.exec(cookie)?.[1];
  const sid = existing ?? randomToken(16);
  return { sid, isNew: !existing, hash: hmac(sid, "visitor").slice(0, 40), secure: requestIsHttps(req) };
}

export function withVisitorCookie<T>(res: NextResponse<T>, visitor: { sid: string; isNew: boolean; secure?: boolean }): NextResponse<T> {
  if (visitor.isNew) {
    res.cookies.set(SID_COOKIE, visitor.sid, {
      httpOnly: true,
      sameSite: "lax",
      secure: visitor.secure ?? false,
      path: "/",
      maxAge: 30 * 86400,
    });
  }
  return res;
}

/** Para Server Components: hash do visitante atual, se já tiver cookie (não cria cookie). */
export async function currentVisitorHash(): Promise<string | null> {
  const sid = (await cookies()).get(SID_COOKIE)?.value;
  return sid && /^[A-Za-z0-9_-]{16,64}$/.test(sid) ? hmac(sid, "visitor").slice(0, 40) : null;
}
