import Link from "next/link";
import { Logo } from "@/components/ui/logo";

export default function NotFound() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-lg flex-col items-start justify-center gap-5 px-6">
      <Logo />
      <h1 className="text-4xl font-extrabold">Página não encontrada</h1>
      <p className="text-ink-soft">O endereço pode estar errado ou a oferta foi removida.</p>
      <div className="flex gap-3">
        <Link href="/ofertas" className="rounded-lg bg-brand-500 px-4 py-2 font-semibold text-white hover:bg-brand-500">Ver ofertas ativas</Link>
        <Link href="/" className="rounded-lg border border-line bg-white px-4 py-2 font-semibold">Início</Link>
      </div>
    </main>
  );
}
