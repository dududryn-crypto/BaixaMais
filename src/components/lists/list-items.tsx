"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { ArrowDownRight, ArrowUpRight, Heart, Minus, Plus, ShoppingCart, Trash2, TicketPercent } from "lucide-react";
import type { ListItemView } from "@/services/lists/lists";
import { ITEM_STATE_LABEL } from "@/services/lists/state";
import { formatBRL } from "@/lib/utils/money";
import { cn } from "@/lib/utils/format";
import { ProductImage } from "@/components/products/product-image";
import { BuyButton } from "@/components/products/tracking";
import { mutateList, showToast, type ListName } from "./list-store";

const STATE_STYLE = {
  active: "bg-good-soft text-good",
  checking: "bg-brand-50 text-brand-700",
  unavailable: "bg-warn-soft text-warn",
  ended: "bg-slate-100 text-ink-soft",
  expired: "bg-slate-100 text-ink-soft",
} as const;

export function ListItems({ items, list }: { items: ListItemView[]; list: ListName }) {
  return (
    <ul className="divide-y divide-line-soft">
      {items.map((it) => (
        <ListItemRow key={it.id} item={it} list={list} />
      ))}
    </ul>
  );
}

function ListItemRow({ item, list }: { item: ListItemView; list: ListName }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const run = (m: Parameters<typeof mutateList>[0], done?: string) =>
    start(async () => {
      const ok = await mutateList(m);
      if (ok) {
        if (done) showToast({ tone: "ok", text: done });
        router.refresh();
      }
    });
  const other: ListName = list === "cart" ? "wishlist" : "cart";
  const ch = item.change;

  return (
    <li className={cn("flex gap-3 py-4 transition-opacity sm:gap-4", pending && "opacity-50")}>
      <Link href={`/ofertas/${item.slug}`} className="relative size-20 shrink-0 overflow-hidden rounded-lg border border-line-soft bg-white sm:size-24">
        <span className="absolute inset-1.5">
          <ProductImage src={item.imageUrl} alt="" />
        </span>
      </Link>

      <div className="flex min-w-0 flex-1 flex-col gap-1.5">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
          <span className="font-semibold text-ink-soft">{item.storeName}</span>
          <span className={cn("inline-flex h-5 items-center rounded-full px-2 font-bold", STATE_STYLE[item.state])}>{ITEM_STATE_LABEL[item.state]}</span>
          {ch.direction === "down" && (
            <span className="inline-flex h-5 items-center gap-0.5 rounded-full bg-good-soft px-2 font-bold text-good">
              <ArrowDownRight className="size-3.5" aria-hidden /> Baixou {formatBRL(ch.diff)}
            </span>
          )}
          {ch.direction === "up" && (
            <span className="inline-flex h-5 items-center gap-0.5 rounded-full bg-bad-soft px-2 font-bold text-bad">
              <ArrowUpRight className="size-3.5" aria-hidden /> Subiu {formatBRL(ch.diff)}
            </span>
          )}
        </div>
        <Link href={`/ofertas/${item.slug}`} className="line-clamp-2 text-sm font-medium leading-snug text-ink hover:text-brand-700">
          {item.title}
        </Link>
        <div className="flex flex-wrap items-baseline gap-x-2">
          <span className={cn("tabular font-display text-lg font-extrabold", item.buyable ? "text-ink" : "text-muted")}>{formatBRL(item.price)}</span>
          {item.originalPrice && <span className="tabular text-xs text-muted line-through">{formatBRL(item.originalPrice)}</span>}
          {ch.direction !== "same" && <span className="tabular text-xs text-muted">salvo por {formatBRL(item.priceAtAdd)}</span>}
        </div>
        {item.couponCode && (
          <p className="inline-flex items-center gap-1 text-xs font-semibold text-[#7a5600]">
            <TicketPercent className="size-3.5" aria-hidden /> Cupom disponível na página da oferta
          </p>
        )}

        <div className="mt-1 flex flex-wrap items-center gap-2">
          {list === "cart" && (
            <div className="inline-flex h-9 items-center rounded-full border border-line bg-white" role="group" aria-label="Quantidade">
              <button type="button" disabled={pending || item.quantity <= 1} onClick={() => run({ action: "qty", dealId: item.dealId, quantity: item.quantity - 1 })} className="grid size-9 place-items-center rounded-full text-ink-soft hover:text-brand-700 disabled:opacity-40" aria-label="Diminuir quantidade">
                <Minus className="size-4" aria-hidden />
              </button>
              <span className="tabular w-6 text-center text-sm font-bold" aria-live="polite">{item.quantity}</span>
              <button type="button" disabled={pending || item.quantity >= 20} onClick={() => run({ action: "qty", dealId: item.dealId, quantity: item.quantity + 1 })} className="grid size-9 place-items-center rounded-full text-ink-soft hover:text-brand-700 disabled:opacity-40" aria-label="Aumentar quantidade">
                <Plus className="size-4" aria-hidden />
              </button>
            </div>
          )}
          {item.buyLink ? (
            <BuyButton dealId={item.dealId} href={item.buyLink} source={list === "cart" ? "carrinho" : "lista-desejos"} size="sm" className="h-9 rounded-full px-4 text-xs">
              Comprar na {item.storeName}
            </BuyButton>
          ) : (
            <Link href={`/ofertas/${item.slug}`} className="inline-flex h-9 items-center rounded-full border border-line px-3 text-xs font-semibold text-ink-soft hover:border-brand-200 hover:text-brand-700">
              Ver oferta
            </Link>
          )}
          <button
            type="button"
            disabled={pending || (other === "cart" && !item.buyable)}
            onClick={() => run({ action: "move", from: list, dealId: item.dealId }, other === "cart" ? "Movido para o carrinho." : "Movido para a lista de desejos.")}
            className="inline-flex h-9 items-center gap-1.5 rounded-full px-3 text-xs font-semibold text-ink-soft hover:bg-brand-50 hover:text-brand-700 disabled:opacity-40"
            title={other === "cart" && !item.buyable ? "Indisponível no momento" : undefined}
          >
            {other === "cart" ? <ShoppingCart className="size-4" aria-hidden /> : <Heart className="size-4" aria-hidden />}
            {other === "cart" ? "Mover para o carrinho" : "Mover para a lista de desejos"}
          </button>
          <button type="button" disabled={pending} onClick={() => run({ action: "remove", list, dealId: item.dealId }, "Item removido.")} className="inline-flex h-9 items-center gap-1.5 rounded-full px-3 text-xs font-semibold text-ink-soft hover:bg-bad-soft hover:text-bad" aria-label={`Remover ${item.title}`}>
            <Trash2 className="size-4" aria-hidden /> Remover
          </button>
        </div>
      </div>

      {list === "cart" && item.buyable && item.quantity > 1 && (
        <p className="tabular hidden shrink-0 text-right text-sm font-bold sm:block">
          {formatBRL((Number(item.price) * item.quantity).toFixed(2))}
          <span className="block text-xs font-normal text-muted">{item.quantity} × {formatBRL(item.price)}</span>
        </p>
      )}
    </li>
  );
}
