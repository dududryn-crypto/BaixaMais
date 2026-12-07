import type { Metadata } from "next";
import { Logo } from "@/components/ui/logo";
import { LoginForm } from "./login-form";
import { redirectIfLoggedIn } from "./actions";
import { checkDatabase } from "@/lib/db/health";
import { DatabaseUnavailable } from "@/components/layout/service-unavailable";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Entrar no painel", robots: { index: false, follow: false } };

export default async function LoginPage() {
  const db = await checkDatabase();
  if (!db.ok) return <DatabaseUnavailable reason={db.reason} hint={db.hint} />;
  await redirectIfLoggedIn();
  return (
    <main className="surface-deep grid min-h-dvh place-items-center px-4">
      <div className="w-full max-w-sm">
        <Logo tone="dark" href="/" />
        <h1 className="mt-8 text-2xl font-extrabold text-white">Painel administrativo</h1>
        <p className="mt-1 text-sm text-brand-100/70">Acesso restrito à equipe.</p>
        <div className="glass mt-6 rounded-2xl p-6">
          <LoginForm />
        </div>
      </div>
    </main>
  );
}
