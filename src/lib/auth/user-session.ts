import { cookies, headers } from "next/headers";
import type { User } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";
import { randomToken, sha256 } from "@/lib/security/crypto";
import { USER_COOKIE_PLAIN, USER_COOKIE_SECURE, USER_COOKIES, USER_SESSION_TTL_SECONDS } from "./constants";
import { clearSessionCookie, isHttpsRequest } from "./cookie-mode";

/**
 * Sessão da conta pública (cliente). Mesmo modelo do painel: token aleatório no cookie
 * httpOnly e só o SHA-256 no banco. Totalmente separada da sessão de administrador.
 */
export type SessionUser = Pick<User, "id" | "name" | "email" | "notifyPriceDrops">;

export async function createUserSession(userId: string): Promise<void> {
  const token = randomToken(32);
  const h = await headers();
  await prisma.userSession.create({
    data: {
      userId,
      tokenHash: sha256(token),
      userAgent: h.get("user-agent")?.slice(0, 300) ?? null,
      lastSeenAt: new Date(),
      expiresAt: new Date(Date.now() + USER_SESSION_TTL_SECONDS * 1000),
    },
  });
  await prisma.user.update({ where: { id: userId }, data: { lastLoginAt: new Date() } });
  const jar = await cookies();
  const secure = await isHttpsRequest();
  const name = secure ? USER_COOKIE_SECURE : USER_COOKIE_PLAIN;
  for (const n of USER_COOKIES) if (n !== name) clearSessionCookie(jar, n);
  jar.set(name, token, {
    httpOnly: true,
    secure,
    sameSite: "lax",
    path: "/",
    maxAge: USER_SESSION_TTL_SECONDS,
  });
}

async function userFromToken(token: string | undefined): Promise<SessionUser | null> {
  if (!token || token.length < 20 || token.length > 200) return null;
  const session = await prisma.userSession.findUnique({
    where: { tokenHash: sha256(token) },
    include: { user: { select: { id: true, name: true, email: true, notifyPriceDrops: true, active: true } } },
  });
  if (!session) return null;
  if (session.expiresAt.getTime() <= Date.now() || !session.user.active) {
    await prisma.userSession.delete({ where: { id: session.id } }).catch(() => undefined);
    return null;
  }
  if (Date.now() - session.lastSeenAt.getTime() > 10 * 60 * 1000) {
    await prisma.userSession.update({ where: { id: session.id }, data: { lastSeenAt: new Date() } }).catch(() => undefined);
  }
  const { active: _a, ...user } = session.user;
  return user;
}

/** Server Components / Server Actions */
export async function getCurrentUser(): Promise<SessionUser | null> {
  const jar = await cookies();
  for (const n of USER_COOKIES) {
    const user = await userFromToken(jar.get(n)?.value);
    if (user) return user;
  }
  return null;
}

/** Route Handlers (lê o cookie da própria requisição) */
export async function getUserFromRequest(req: Request): Promise<SessionUser | null> {
  const cookie = req.headers.get("cookie") ?? "";
  for (const n of USER_COOKIES) {
    const m = new RegExp(`(?:^|;\\s*)${n.replace(/-/g, "\\-")}=([^;]+)`).exec(cookie);
    if (m?.[1]) {
      const user = await userFromToken(decodeURIComponent(m[1]));
      if (user) return user;
    }
  }
  return null;
}

export async function destroyUserSession(): Promise<void> {
  const jar = await cookies();
  for (const n of USER_COOKIES) {
    const token = jar.get(n)?.value;
    if (token) await prisma.userSession.deleteMany({ where: { tokenHash: sha256(token) } });
    clearSessionCookie(jar, n);
  }
}

export async function purgeExpiredUserSessions(): Promise<number> {
  const r = await prisma.userSession.deleteMany({ where: { expiresAt: { lt: new Date() } } });
  return r.count;
}
