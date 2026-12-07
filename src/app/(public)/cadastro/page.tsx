import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth/user-session";
import { getSetting } from "@/services/settings/settings";
import { AuthShell } from "@/components/layout/auth-shell";
import { SignupForm } from "../entrar/auth-forms";
import { safeNextParam } from "@/lib/auth/next-param";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Criar conta", robots: { index: false, follow: false } };

type Props = { searchParams: Promise<{ next?: string }> };

export default async function SignupPage({ searchParams }: Props) {
  const next = safeNextParam((await searchParams).next);
  if (await getCurrentUser()) redirect(next);
  const enabled = await getSetting("accounts.signupEnabled");
  return (
    <AuthShell
      title="Criar conta"
      subtitle="Grátis. Só pedimos nome e e-mail."
      footer={<p>Já tem conta? <Link href={`/entrar?next=${encodeURIComponent(next)}`} className="font-semibold text-brand-700 hover:underline">Entrar</Link></p>}
    >
      {enabled ? <SignupForm next={next} /> : <p className="rounded-lg bg-warn-soft px-3 py-2 text-sm text-warn">Novos cadastros estão temporariamente desativados. Você pode continuar salvando itens neste navegador.</p>}
    </AuthShell>
  );
}
