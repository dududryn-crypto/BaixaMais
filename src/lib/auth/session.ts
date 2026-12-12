import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import type { Admin, AdminRole } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";
import { randomToken, sha256 } from "@/lib/security/crypto";
import { SESSION_COOKIE_PLAIN, SESSION_COOKIE_SECURE, SESSION_COOKIES, SESSION_IDLE_SECONDS, SESSION_TTL_SECONDS } from "./constants";
import { clearSessionCookie, isHttpsRequest } from "./cookie-mode";

export type SessionAdmin = Pick<Admin, "id" | "name" | "email" | "role">;

const ROLE_RANK: Record<AdminRole, number> = { EDITOR: 1, ADMIN: 2, OWNER: 3 };

export function roleAtLeast(role: AdminRole, required: AdminRole): boolean {
  return ROLE_RANK[role] >= ROLE_RANK[required];
}

export async function createSession(adminId: string): Promise<void> {
  const token = randomToken(32);
  const h = await headers();
  await prisma.adminSession.create({
    data: {
      adminId,
      tokenHash: sha256(token),
      userAgent: h.get("user-agent")?.slice(0, 300) ?? null,
      // Hora gravada pelo app (UTC). O padrão do banco usa o fuso do PostgreSQL e podia ficar defasado.
      lastSeenAt: new Date(),
      expiresAt: new Date(Date.now() + SESSION_TTL_SECONDS * 1000),
    },
  });
  const jar = await cookies();
  const secure = await isHttpsRequest();
  const name = secure ? SESSION_COOKIE_SECURE : SESSION_COOKIE_PLAIN;
  for (const n of SESSION_COOKIES) if (n !== name) clearSessionCookie(jar, n);
  jar.set(name, token, {
    httpOnly: true,
    secure,
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_TTL_SECONDS,
  });
}

/** Valida a sessão no banco. Toda rota/ação administrativa passa por aqui. */
export async function getCurrentAdmin(): Promise<SessionAdmin | null> {
  const jar = await cookies();
  // Pode haver dois cookies (um velho de outra versão e o atual): vale o primeiro que for válido.
  const tokens = SESSION_COOKIES.map((n) => jar.get(n)?.value).filter((t): t is string => Boolean(t));
  if (tokens.length === 0) return null;
  for (const token of tokens) {
    const admin = await adminFromToken(token);
    if (admin) return admin;
  }
  console.warn("[admin] Cookie de sessão presente, mas nenhuma sessão válida no banco (expirada, de outro banco ou encerrada). Faça login de novo.");
  return null;
}

async function adminFromToken(token: string): Promise<SessionAdmin | null> {
  if (token.length < 20 || token.length > 200) return null;
  const session = await prisma.adminSession.findUnique({
    where: { tokenHash: sha256(token) },
    include: { admin: { select: { id: true, name: true, email: true, role: true, active: true } } },
  });
  if (!session) return null;

  const now = Date.now();
  // Ociosidade medida pela última atividade; se a data vier "no futuro" ou muito defasada por fuso, não derruba
  const lastSeen = Math.min(session.lastSeenAt.getTime(), now);
  const idleExpired = now - lastSeen > SESSION_IDLE_SECONDS * 1000 + 6 * 60 * 60 * 1000;
  if (session.expiresAt.getTime() <= now || idleExpired || !session.admin.active) {
    await prisma.adminSession.delete({ where: { id: session.id } }).catch(() => undefined);
    return null;
  }

  if (now - session.lastSeenAt.getTime() > 5 * 60 * 1000) {
    await prisma.adminSession
      .update({ where: { id: session.id }, data: { lastSeenAt: new Date() } })
      .catch(() => undefined);
  }

  const { active: _active, ...admin } = session.admin;
  return admin;
}

/** Para Server Components e Server Actions: redireciona ao login se não autenticado. */
export async function requireAdmin(minRole: AdminRole = "EDITOR"): Promise<SessionAdmin> {
  const admin = await getCurrentAdmin();
  if (!admin) redirect("/admin/login");
  if (!roleAtLeast(admin.role, minRole)) redirect("/admin/dashboard?erro=permissao");
  return admin;
}

/** Para Route Handlers: retorna null em vez de redirecionar. */
export async function getAdminForApi(minRole: AdminRole = "EDITOR"): Promise<SessionAdmin | null> {
  const admin = await getCurrentAdmin();
  if (!admin || !roleAtLeast(admin.role, minRole)) return null;
  return admin;
}

export async function destroySession(): Promise<void> {
  const jar = await cookies();
  for (const n of SESSION_COOKIES) {
    const token = jar.get(n)?.value;
    if (token) await prisma.adminSession.deleteMany({ where: { tokenHash: sha256(token) } });
    clearSessionCookie(jar, n);
  }
}

export async function purgeExpiredSessions(): Promise<number> {
  const res = await prisma.adminSession.deleteMany({ where: { expiresAt: { lt: new Date() } } });
  return res.count;
}
