import { getCurrentUser, type SessionUser } from "@/lib/auth/user-session";
import { currentVisitorHash } from "@/lib/security/visitor";
import type { Owner } from "./lists";

/** Dono das listas para páginas do servidor: conta logada ou visitante (se já tem cookie). */
export async function pageOwner(): Promise<{ owner: Owner | null; user: SessionUser | null }> {
  const user = await getCurrentUser().catch(() => null);
  if (user) return { owner: { userId: user.id }, user };
  const vh = await currentVisitorHash();
  return { owner: vh ? { visitorHash: vh } : null, user: null };
}
