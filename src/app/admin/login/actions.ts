"use server";

import { redirect } from "next/navigation";
import { prisma } from "@/lib/db/prisma";
import { authenticate } from "@/lib/auth/login";
import { createSession, destroySession, getCurrentAdmin } from "@/lib/auth/session";
import { clientKey } from "@/lib/security/request";

export type LoginState = { error?: string } | undefined;

export async function loginAction(_prev: LoginState, formData: FormData): Promise<LoginState> {
  const result = await authenticate(
    { email: formData.get("email"), password: formData.get("password") },
    await clientKey(),
    {
      findAdminByEmail: (email) =>
        prisma.admin.findUnique({ where: { email }, select: { id: true, passwordHash: true, active: true } }),
      onSuccess: async (adminId) => {
        await prisma.admin.update({ where: { id: adminId }, data: { lastLoginAt: new Date() } });
        await createSession(adminId);
      },
    },
  );
  if (!result.ok) {
    if (result.reason === "rate_limited") {
      const min = Math.ceil((result.retryAfterSeconds ?? 900) / 60);
      return { error: `Muitas tentativas. Tente novamente em ${min} min.` };
    }
    if (result.reason === "invalid_input") return { error: "Informe um e-mail válido e a senha." };
    return { error: "E-mail ou senha incorretos." };
  }
  redirect("/admin/dashboard");
}

export async function logoutAction() {
  await destroySession();
  redirect("/admin/login");
}

export async function redirectIfLoggedIn() {
  if (await getCurrentAdmin()) redirect("/admin/dashboard");
}
