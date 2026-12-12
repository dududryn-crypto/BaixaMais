import { z } from "zod";
import { getDummyHash, verifyPassword } from "./password";
import { LIMITS, rateLimit, resetRateLimit, type RateLimitStore } from "@/lib/security/rate-limit";
import { sha256 } from "@/lib/security/crypto";

export const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email("E-mail inválido").max(200),
  password: z.string().min(1, "Informe a senha").max(200),
});

export type LoginAdminRecord = { id: string; passwordHash: string; active: boolean };

export type LoginDeps = {
  findAdminByEmail: (email: string) => Promise<LoginAdminRecord | null>;
  onSuccess: (adminId: string) => Promise<void>;
  store?: RateLimitStore;
};

export type LoginResult =
  | { ok: true; adminId: string }
  | { ok: false; reason: "invalid_input" | "invalid_credentials" | "rate_limited"; retryAfterSeconds?: number };

/**
 * Autenticação com proteção contra força bruta:
 * - limite por IP (anônimo) e por e-mail;
 * - tempo de resposta equalizado (hash fictício quando o e-mail não existe);
 * - mensagem de erro genérica (não revela se o e-mail existe).
 */
export async function authenticate(input: unknown, ipKey: string, deps: LoginDeps): Promise<LoginResult> {
  const parsed = loginSchema.safeParse(input);
  if (!parsed.success) return { ok: false, reason: "invalid_input" };
  const { email, password } = parsed.data;

  const emailKey = `login:email:${sha256(email).slice(0, 24)}`;
  const ipLimit = await rateLimit(`login:ip:${ipKey}`, LIMITS.loginPerIp.limit, LIMITS.loginPerIp.window, deps.store);
  const emailLimit = await rateLimit(emailKey, LIMITS.loginPerEmail.limit, LIMITS.loginPerEmail.window, deps.store);
  if (!ipLimit.allowed || !emailLimit.allowed) {
    return {
      ok: false,
      reason: "rate_limited",
      retryAfterSeconds: Math.max(ipLimit.retryAfterSeconds, emailLimit.retryAfterSeconds),
    };
  }

  const admin = await deps.findAdminByEmail(email);
  const valid = admin
    ? await verifyPassword(password, admin.passwordHash)
    : (await verifyPassword(password, await getDummyHash()), false);

  if (!admin || !valid || !admin.active) return { ok: false, reason: "invalid_credentials" };

  await resetRateLimit(emailKey, deps.store);
  await deps.onSuccess(admin.id);
  return { ok: true, adminId: admin.id };
}
