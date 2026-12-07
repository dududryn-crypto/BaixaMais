import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { BellRing, Heart, LogOut, ShoppingCart } from "lucide-react";
import { getCurrentUser } from "@/lib/auth/user-session";
import { getListState, listNotifications } from "@/services/lists/lists";
import { formatDateTime } from "@/lib/utils/format";
import { SubmitButton } from "@/components/ui/submit-button";
import { deleteAccountAction, markNotificationsReadAction, savePreferencesAction, userLogoutAction } from "./actions";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Minha conta", robots: { index: false, follow: false } };

type Props = { searchParams: Promise<{ salvo?: string; erro?: string }> };

export default async function AccountPage({ searchParams }: Props) {
  const user = await getCurrentUser();
  if (!user) redirect("/entrar?next=/conta");
  const sp = await searchParams;
  const [state, notes] = await Promise.all([getListState({ userId: user.id }), listNotifications(user.id)]);
  const unread = notes.filter((n) => !n.readAt).length;

  return (
    <div className="mx-auto max-w-5xl px-3 pb-14 pt-6 sm:px-6 sm:pt-8">
      <header className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold sm:text-3xl">Olá, {user.name.split(/\s+/)[0]}</h1>
          <p className="text-sm text-muted">{user.email}</p>
        </div>
        <form action={userLogoutAction}>
          <SubmitButton variant="secondary" size="sm" className="rounded-full">
            <LogOut className="size-4" aria-hidden /> Sair
          </SubmitButton>
        </form>
      </header>

      <div className="grid gap-3 sm:grid-cols-2">
        <Link href="/lista-de-desejos" className="group flex items-center gap-4 rounded-2xl border border-line bg-white p-5 transition-[border-color,box-shadow] hover:border-brand-200 hover:shadow-lift">
          <span className="grid size-12 place-items-center rounded-xl bg-[#fff0f5] text-[#e0245e]"><Heart className="size-6" aria-hidden /></span>
          <span>
            <span className="block font-display text-lg font-bold">Lista de desejos</span>
            <span className="text-sm text-muted">{state.wishlist.length} {state.wishlist.length === 1 ? "item salvo" : "itens salvos"}</span>
          </span>
        </Link>
        <Link href="/carrinho" className="group flex items-center gap-4 rounded-2xl border border-line bg-white p-5 transition-[border-color,box-shadow] hover:border-brand-200 hover:shadow-lift">
          <span className="grid size-12 place-items-center rounded-xl bg-brand-50 text-brand-600"><ShoppingCart className="size-6" aria-hidden /></span>
          <span>
            <span className="block font-display text-lg font-bold">Carrinho</span>
            <span className="text-sm text-muted">{state.cartUnits} {state.cartUnits === 1 ? "unidade" : "unidades"}</span>
          </span>
        </Link>
      </div>

      <section className="mt-6 rounded-2xl border border-line bg-white p-5" aria-labelledby="avisos">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="avisos" className="flex items-center gap-2 font-display text-lg font-bold">
            <BellRing className="size-5 text-brand-500" aria-hidden /> Avisos de preço
            {unread > 0 && <span className="rounded-full bg-accent-400 px-2 text-xs font-bold text-ink">{unread} novos</span>}
          </h2>
          {unread > 0 && (
            <form action={markNotificationsReadAction}>
              <SubmitButton variant="ghost" size="sm">Marcar como lidos</SubmitButton>
            </form>
          )}
        </div>
        {notes.length === 0 ? (
          <p className="mt-3 text-sm text-muted">Nenhum aviso ainda. Quando um item salvo baixar de preço ou voltar ao estoque, ele aparece aqui.</p>
        ) : (
          <ul className="mt-3 divide-y divide-line-soft">
            {notes.map((n) => (
              <li key={n.id} className="flex gap-3 py-3">
                <span className={`mt-1.5 size-2 shrink-0 rounded-full ${n.readAt ? "bg-line" : "bg-brand-500"}`} aria-hidden />
                <div className="min-w-0">
                  {n.deal ? (
                    <Link href={`/ofertas/${n.deal.slug}`} className="text-sm font-semibold text-ink hover:text-brand-700">{n.title}</Link>
                  ) : (
                    <p className="text-sm font-semibold">{n.title}</p>
                  )}
                  <p className="text-sm text-ink-soft">{n.message}</p>
                  <p className="mt-0.5 text-xs text-muted">{formatDateTime(n.createdAt)}</p>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="mt-6 grid gap-4 md:grid-cols-2">
        <form action={savePreferencesAction} className="rounded-2xl border border-line bg-white p-5">
          <h2 className="font-display text-lg font-bold">Preferências</h2>
          <label className="mt-3 flex items-start gap-2.5 text-sm">
            <input type="checkbox" name="notifyPriceDrops" defaultChecked={user.notifyPriceDrops} className="mt-0.5 size-4 accent-brand-500" />
            <span>Avisar quando um item salvo baixar de preço ou voltar ao estoque</span>
          </label>
          {sp.salvo && <p className="mt-2 text-sm text-good">Preferências salvas.</p>}
          <SubmitButton size="sm" className="mt-4 rounded-full">Salvar</SubmitButton>
        </form>

        <form action={deleteAccountAction} className="rounded-2xl border border-bad/20 bg-white p-5">
          <h2 className="font-display text-lg font-bold">Excluir conta</h2>
          <p className="mt-1 text-sm text-muted">Apaga na hora seu nome, e-mail, carrinho, lista de desejos e avisos. Não dá para desfazer.</p>
          <label htmlFor="confirm" className="mt-3 block text-sm font-semibold">Digite EXCLUIR para confirmar</label>
          <input id="confirm" name="confirm" autoComplete="off" className="field mt-1.5 h-10" />
          {sp.erro === "confirmacao" && <p className="mt-2 text-sm text-bad">Digite EXCLUIR exatamente como mostrado.</p>}
          <SubmitButton variant="danger" size="sm" className="mt-4 rounded-full" confirm="Excluir sua conta definitivamente?">Excluir minha conta</SubmitButton>
        </form>
      </section>
    </div>
  );
}
