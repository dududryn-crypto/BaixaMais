"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { prisma } from "@/lib/db/prisma";
import { authenticate } from "@/lib/auth/login";
import { hashPassword, userPasswordPolicy } from "@/lib/auth/password";
import { createUserSession, destroyUserSession, getCurrentUser } from "@/lib/auth/user-session";
import { clientKey } from "@/lib/security/request";
import { safeNextParam } from "@/lib/auth/next-param";
import { rateLimit } from "@/lib/security/rate-limit";
import { sanitizeText } from "@/lib/security/sanitize";
import { currentVisitorHash } from "@/lib/security/visitor";
import { markAllRead, mergeVisitorIntoUser } from "@/services/lists/lists";
import { getSetting } from "@/services/settings/settings";

export type AuthState = { error?: string; fields?: Record<string, string> } | undefined;

const safeNext = (v: FormDataEntryValue | null) => safeNextParam(v);

async function bringVisitorItems(userId: string) {
  const vh = await currentVisitorHash();
  if (vh) await mergeVisitorIntoUser(vh, userId).catch(() => undefined);
}

export async function userLoginAction(_prev: AuthState, formData: FormData): Promise<AuthState> {
  const email = String(formData.get("email") ?? "");
  const result = await authenticate({ email, password: formData.get("password") }, `u:${await clientKey()}`, {
    findAdminByEmail: (e) => prisma.user.findUnique({ where: { email: e }, select: { id: true, passwordHash: true, active: true } }),
    onSuccess: async (userId) => {
      await createUserSession(userId);
      await bringVisitorItems(userId);
    },
  });
  if (!result.ok) {
    if (result.reason === "rate_limited") return { error: `Muitas tentativas. Tente novamente em ${Math.ceil((result.retryAfterSeconds ?? 900) / 60)} min.`, fields: { email } };
    if (result.reason === "invalid_input") return { error: "Informe um e-mail válido e a senha.", fields: { email } };
    return { error: "E-mail ou senha incorretos.", fields: { email } };
  }
  redirect(safeNext(formData.get("next")));
}

const signupSchema = z.object({
  name: z.string().trim().min(2, "Informe seu nome.").max(80),
  email: z.string().trim().toLowerCase().email("E-mail inválido.").max(200),
  password: z.string().max(200).refine((p) => userPasswordPolicy.test(p), userPasswordPolicy.describe),
  terms: z.literal("on", { message: "É preciso aceitar os termos e a política de privacidade." }),
});

export async function signupAction(_prev: AuthState, formData: FormData): Promise<AuthState> {
  if (!(await getSetting("accounts.signupEnabled"))) return { error: "Novos cadastros estão temporariamente desativados." };
  const fields = { name: String(formData.get("name") ?? ""), email: String(formData.get("email") ?? "") };
  const rl = await rateLimit(`signup:ip:${await clientKey()}`, 5, 60 * 60);
  if (!rl.allowed) return { error: "Muitos cadastros a partir desta conexão. Tente mais tarde.", fields };
  const parsed = signupSchema.safeParse({ name: formData.get("name"), email: formData.get("email"), password: formData.get("password"), terms: formData.get("terms") });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Dados inválidos.", fields };
  const { name, email, password } = parsed.data;
  const exists = await prisma.user.findUnique({ where: { email }, select: { id: true } });
  // Mensagem neutra: não confirma se o e-mail tem conta
  if (exists) return { error: "Não foi possível criar a conta com este e-mail. Se você já tem conta, entre com sua senha.", fields };
  const user = await prisma.user.create({ data: { name: sanitizeText(name, 80), email, passwordHash: await hashPassword(password) } });
  await createUserSession(user.id);
  await bringVisitorItems(user.id);
  redirect(safeNext(formData.get("next")));
}

export async function userLogoutAction() {
  await destroyUserSession();
  redirect("/");
}

export async function markNotificationsReadAction() {
  const user = await getCurrentUser();
  if (!user) redirect("/entrar");
  await markAllRead(user.id);
  redirect("/conta");
}

export async function savePreferencesAction(formData: FormData) {
  const user = await getCurrentUser();
  if (!user) redirect("/entrar");
  await prisma.user.update({ where: { id: user.id }, data: { notifyPriceDrops: formData.get("notifyPriceDrops") === "on" } });
  redirect("/conta?salvo=1");
}

export async function deleteAccountAction(formData: FormData) {
  const user = await getCurrentUser();
  if (!user) redirect("/entrar");
  if (formData.get("confirm") !== "EXCLUIR") redirect("/conta?erro=confirmacao");
  await destroyUserSession();
  // Cascata apaga sessões, itens salvos e avisos
  await prisma.user.delete({ where: { id: user.id } });
  redirect("/?conta=excluida");
}
