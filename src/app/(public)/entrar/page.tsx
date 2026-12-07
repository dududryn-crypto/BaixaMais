import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth/user-session";
import { AuthShell } from "@/components/layout/auth-shell";
import { UserLoginForm } from "./auth-forms";
import { safeNextParam } from "@/lib/auth/next-param";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Entrar", robots: { index: false, follow: false } };

type Props = { searchParams: Promise<{ next?: string }> };

export default async function LoginPage({ searchParams }: Props) {
  const next = safeNextParam((await searchParams).next);
  if (await getCurrentUser()) redirect(next);
  return (
    <AuthShell
      title="Entrar"
      subtitle="Use o e-mail e a senha da sua conta."
      footer={
        <>
          <p>
            Ainda não tem conta?{" "}
            <Link href={`/cadastro?next=${encodeURIComponent(next)}`} className="font-semibold text-brand-700 hover:underline">Criar conta grátis</Link>
          </p>
          <p className="mt-2 text-xs text-muted">Esqueceu a senha? Escreva pela página de <Link href="/contato" className="underline">contato</Link> usando o e-mail da conta.</p>
        </>
      }
    >
      <UserLoginForm next={next} />
    </AuthShell>
  );
}
