import Link from "next/link";
import { Heart, ShoppingCart, Info, UserRound } from "lucide-react";
import { getList } from "@/services/lists/lists";
import { pageOwner } from "@/services/lists/owner";
import { formatBRL } from "@/lib/utils/money";
import { ListItems } from "./list-items";

/** Página do carrinho ou da lista de desejos (mesmo layout, regras diferentes). */
export async function ListPage({ kind }: { kind: "CART" | "WISHLIST" }) {
  const { owner, user } = await pageOwner();
  const data = owner ? await getList(owner, kind) : null;
  const items = data?.items ?? [];
  const isCart = kind === "CART";
  const title = isCart ? "Carrinho" : "Lista de desejos";
  const Icon = isCart ? ShoppingCart : Heart;
  const stores = [...new Set(items.filter((i) => i.buyable).map((i) => i.storeName))];

  return (
    <div className="mx-auto max-w-6xl px-3 pb-14 pt-5 sm:px-6 sm:pt-7">
      <header className="mb-5 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-extrabold sm:text-3xl">
            <Icon className="size-7 text-brand-500" aria-hidden /> {title}
          </h1>
          <p className="mt-1 text-sm text-muted">
            {isCart
              ? "Organize o que você vai comprar. A compra é feita no site de cada loja, pelo botão de cada item."
              : "Produtos que você quer acompanhar. Quando o preço baixar, mostramos aqui" + (user ? " e avisamos na sua conta." : ".")}
          </p>
        </div>
        <Link href={isCart ? "/lista-de-desejos" : "/carrinho"} className="inline-flex h-10 items-center gap-2 rounded-full border border-line bg-white px-4 text-sm font-semibold text-ink-soft hover:border-brand-200 hover:text-brand-700">
          {isCart ? <Heart className="size-4" aria-hidden /> : <ShoppingCart className="size-4" aria-hidden />}
          {isCart ? "Ver lista de desejos" : "Ver carrinho"}
        </Link>
      </header>

      {!user && (
        <div className="mb-5 flex flex-wrap items-center gap-3 rounded-xl border border-brand-100 bg-brand-50 px-4 py-3 text-sm text-brand-800">
          <UserRound className="size-5 shrink-0" aria-hidden />
          <p className="flex-1">Sem conta, seus itens ficam salvos só neste navegador. Entre ou crie uma conta para guardar tudo e receber avisos de preço. Nada do que você salvou se perde.</p>
          <Link href={`/entrar?next=${isCart ? "/carrinho" : "/lista-de-desejos"}`} className="inline-flex h-9 items-center rounded-full bg-brand-500 px-4 font-semibold text-white hover:bg-brand-500">
            Entrar
          </Link>
        </div>
      )}

      {items.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-line bg-white px-6 py-14 text-center">
          <Icon className="mx-auto size-10 text-brand-200" aria-hidden />
          <p className="mt-3 font-display text-lg font-bold">{isCart ? "Seu carrinho está vazio" : "Sua lista de desejos está vazia"}</p>
          <p className="mx-auto mt-1 max-w-sm text-sm text-muted">
            {isCart ? "Toque no carrinho de qualquer oferta para juntar aqui o que você pretende comprar." : "Toque no coração de uma oferta para acompanhar o preço dela."}
          </p>
          <Link href="/ofertas" className="mt-5 inline-flex h-10 items-center rounded-full bg-brand-500 px-5 text-sm font-semibold text-white hover:bg-brand-500">
            Explorar ofertas
          </Link>
        </div>
      ) : (
        <div className={isCart ? "grid gap-5 lg:grid-cols-[1fr_20rem] lg:items-start" : ""}>
          <section aria-label="Itens" className="rounded-2xl border border-line bg-white px-4 sm:px-5">
            <ListItems items={items} list={isCart ? "cart" : "wishlist"} />
          </section>

          {isCart && data && (
            <aside aria-label="Resumo" className="space-y-3 rounded-2xl border border-line bg-white p-5 lg:sticky lg:top-32">
              <h2 className="font-display text-lg font-bold">Resumo</h2>
              <dl className="tabular space-y-2 text-sm">
                <div className="flex justify-between"><dt className="text-muted">Itens disponíveis</dt><dd className="font-semibold">{data.totals.units}</dd></div>
                <div className="flex justify-between"><dt className="text-muted">Subtotal</dt><dd className="font-semibold">{formatBRL(data.totals.subtotal)}</dd></div>
                <div className="flex justify-between border-t border-line-soft pt-2 text-base"><dt className="font-semibold">Total estimado</dt><dd className="font-display font-extrabold text-brand-700">{formatBRL(data.totals.subtotal)}</dd></div>
              </dl>
              <p className="flex gap-2 text-xs leading-relaxed text-muted">
                <Info className="mt-0.5 size-3.5 shrink-0" aria-hidden />
                <span>
                  Estimativa sem frete, cupons e impostos, com o último preço conferido em cada loja. {stores.length > 1 ? `Seus itens estão em ${stores.length} lojas; cada uma finaliza a compra no próprio site.` : "A compra é finalizada no site da loja."}
                  {data.totals.excluded > 0 && ` ${data.totals.excluded} item(ns) indisponível(is) ficaram fora do total.`}
                </span>
              </p>
            </aside>
          )}
        </div>
      )}
    </div>
  );
}
