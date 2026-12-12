import type { ReactNode } from "react";
import { BellRing, Heart, ShoppingCart } from "lucide-react";

/** Moldura das telas de entrar/cadastrar: formulário + o que a conta oferece */
export function AuthShell({ title, subtitle, children, footer }: { title: string; subtitle: string; children: ReactNode; footer: ReactNode }) {
  return (
    <div className="mx-auto grid max-w-5xl gap-6 px-3 py-8 sm:px-6 sm:py-12 md:grid-cols-[1fr_1.05fr] md:items-stretch">
      <section className="rounded-2xl border border-line bg-white p-6 sm:p-8">
        <h1 className="text-2xl font-extrabold">{title}</h1>
        <p className="mt-1 text-sm text-muted">{subtitle}</p>
        <div className="mt-6">{children}</div>
        <div className="mt-6 border-t border-line-soft pt-4 text-sm text-ink-soft">{footer}</div>
      </section>
      <aside className="surface-deep flex flex-col justify-center rounded-2xl p-6 sm:p-8">
        <p className="font-display text-xl font-bold leading-snug">Sua conta guarda o que você quer comprar e avisa quando o preço baixa.</p>
        <ul className="mt-6 space-y-4 text-sm text-brand-50">
          <li className="flex gap-3"><Heart className="mt-0.5 size-5 shrink-0 text-accent-400" aria-hidden /> Lista de desejos sincronizada em qualquer aparelho.</li>
          <li className="flex gap-3"><BellRing className="mt-0.5 size-5 shrink-0 text-accent-400" aria-hidden /> Aviso no site quando um item salvo baixar de preço ou voltar ao estoque.</li>
          <li className="flex gap-3"><ShoppingCart className="mt-0.5 size-5 shrink-0 text-accent-400" aria-hidden /> Carrinho com total estimado por loja. Os itens que você já salvou sem conta vêm junto.</li>
        </ul>
      </aside>
    </div>
  );
}
