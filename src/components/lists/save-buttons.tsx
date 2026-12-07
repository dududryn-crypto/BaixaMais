"use client";

import Link from "next/link";
import { Heart, Loader2, ShoppingCart, Check, CircleAlert, Bell } from "lucide-react";
import { cn } from "@/lib/utils/format";
import { mutateList, showToast, useLists, useToasts } from "./list-store";

/** Coração (lista de desejos). Funciona sem conta; com conta, sincroniza entre aparelhos. */
export function WishlistButton({ dealId, className, withLabel = false }: { dealId: string; className?: string; withLabel?: boolean }) {
  const s = useLists();
  const saved = s.wishlist.has(dealId);
  const busy = s.pending.has(`add:${dealId}`) || s.pending.has(`remove:${dealId}`);
  const toggle = async () => {
    const ok = await mutateList(saved ? { action: "remove", list: "wishlist", dealId } : { action: "add", list: "wishlist", dealId });
    if (ok && !saved) showToast({ tone: "ok", text: "Salvo na lista de desejos. Avisamos se o preço baixar.", href: "/lista-de-desejos", hrefLabel: "Ver lista" });
  };
  return (
    <button
      type="button"
      onClick={toggle}
      disabled={busy || !s.loaded}
      aria-pressed={saved}
      aria-label={saved ? "Remover da lista de desejos" : "Salvar na lista de desejos"}
      title={saved ? "Na sua lista de desejos" : "Salvar na lista de desejos"}
      className={cn(
        "relative z-10 inline-flex items-center justify-center gap-1.5 rounded-full transition-[background-color,color,transform] active:scale-90 disabled:cursor-wait",
        withLabel ? "h-11 border px-4 text-sm font-semibold" : "size-8",
        saved ? "text-[#e0245e]" : "text-ink-soft hover:text-[#e0245e]",
        withLabel ? (saved ? "border-[#f7c1d2] bg-[#fff0f5]" : "border-line bg-white hover:border-[#f7c1d2]") : "hover:bg-[#fff0f5]",
        className,
      )}
    >
      {busy ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Heart className={cn("size-[1.05rem]", saved && "fill-current")} aria-hidden />}
      {withLabel && <span>{saved ? "Salvo" : "Salvar"}</span>}
    </button>
  );
}

/** "Criar alerta": salva na lista de desejos e avisa quando o preço baixar (mesmo recurso da lista). */
export function AlertButton({ dealId, label, className }: { dealId: string; label?: string; className?: string }) {
  const s = useLists();
  const saved = s.wishlist.has(dealId);
  const busy = s.pending.has(`add:${dealId}`) || s.pending.has(`remove:${dealId}`);
  const toggle = async () => {
    const ok = await mutateList(saved ? { action: "remove", list: "wishlist", dealId } : { action: "add", list: "wishlist", dealId });
    if (ok && !saved) showToast({ tone: "ok", text: "Alerta criado. Avisamos quando o preço baixar.", href: "/lista-de-desejos", hrefLabel: "Ver alertas" });
  };
  return (
    <button
      type="button"
      onClick={toggle}
      disabled={busy || !s.loaded}
      aria-pressed={saved}
      className={cn(
        "inline-flex h-10 min-w-0 items-center gap-2 rounded-full border px-4 text-sm transition-colors disabled:cursor-wait",
        saved ? "border-brand-300 bg-brand-50 text-brand-800" : "border-line bg-white text-ink hover:border-brand-400",
        className,
      )}
    >
      {busy ? <Loader2 className="size-4 shrink-0 animate-spin" aria-hidden /> : <Bell className={cn("size-4 shrink-0", saved && "fill-current")} aria-hidden />}
      <span className="truncate">
        <span className="font-bold">{saved ? "Alerta criado" : "Criar alerta"}</span>
        {label && !saved && <span className="font-normal text-ink-soft"> {label}</span>}
      </span>
    </button>
  );
}

/** Adicionar ao carrinho. Não é checkout: o carrinho organiza o que você pretende comprar em cada loja. */
export function CartButton({ dealId, className, withLabel = false, disabled = false }: { dealId: string; className?: string; withLabel?: boolean; disabled?: boolean }) {
  const s = useLists();
  const inCart = s.cart.has(dealId);
  const busy = s.pending.has(`add:${dealId}`);
  const add = async () => {
    if (inCart) return;
    const ok = await mutateList({ action: "add", list: "cart", dealId });
    if (ok) showToast({ tone: "ok", text: "Adicionado ao carrinho.", href: "/carrinho", hrefLabel: "Ver carrinho" });
  };
  if (inCart) {
    return (
      <Link
        href="/carrinho"
        className={cn(
          "relative z-10 inline-flex items-center justify-center gap-1.5 rounded-full bg-brand-50 font-semibold text-brand-700 hover:bg-brand-100",
          withLabel ? "h-11 px-4 text-sm" : "size-8",
          className,
        )}
        title="Já está no carrinho"
        aria-label="Já está no carrinho — abrir carrinho"
      >
        <Check className="size-4" aria-hidden />
        {withLabel && <span>No carrinho</span>}
      </Link>
    );
  }
  return (
    <button
      type="button"
      onClick={add}
      disabled={busy || disabled || !s.loaded}
      aria-label="Adicionar ao carrinho"
      title={disabled ? "Oferta indisponível no momento" : "Adicionar ao carrinho"}
      className={cn(
        "relative z-10 inline-flex items-center justify-center gap-1.5 rounded-full text-ink-soft transition-[background-color,color,transform] hover:bg-brand-50 hover:text-brand-700 active:scale-90 disabled:cursor-not-allowed disabled:opacity-50",
        withLabel ? "h-11 border border-line bg-white px-4 text-sm font-semibold hover:border-brand-200" : "size-8",
        className,
      )}
    >
      {busy ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <ShoppingCart className="size-[1.05rem]" aria-hidden />}
      {withLabel && <span>Carrinho</span>}
    </button>
  );
}

/** Ícones do cabeçalho com contadores */
export function ListShortcuts() {
  const s = useLists();
  const wish = s.wishlist.size;
  return (
    <>
      <Link href="/lista-de-desejos" className="relative inline-flex size-10 items-center justify-center rounded-full text-white/80 transition-colors hover:bg-white/10 hover:text-white" aria-label={`Lista de desejos${wish ? `: ${wish} itens` : ""}`} title="Lista de desejos">
        <Heart className="size-5" aria-hidden />
        {wish > 0 && <Count n={wish} />}
      </Link>
      <Link href="/carrinho" className="relative inline-flex size-10 items-center justify-center rounded-full text-white/80 transition-colors hover:bg-white/10 hover:text-white" aria-label={`Carrinho${s.cartUnits ? `: ${s.cartUnits} itens` : ""}`} title="Carrinho">
        <ShoppingCart className="size-5" aria-hidden />
        {s.cartUnits > 0 && <Count n={s.cartUnits} />}
      </Link>
    </>
  );
}

function Count({ n }: { n: number }) {
  return (
    <span key={n} className="animate-rise-in tabular absolute -right-0.5 -top-0.5 inline-flex h-[1.1rem] min-w-[1.1rem] items-center justify-center rounded-full bg-accent-400 px-1 text-[0.65rem] font-bold leading-none text-brand-900 ring-2 ring-brand-900">
      {n > 99 ? "99+" : n}
    </span>
  );
}

export function Toaster() {
  const toasts = useToasts();
  return (
    <div aria-live="polite" className="pointer-events-none fixed inset-x-0 bottom-4 z-[60] flex flex-col items-center gap-2 px-3 sm:bottom-6">
      {toasts.map((t) => (
        <div
          key={t.id}
          role={t.tone === "error" ? "alert" : "status"}
          className={cn(
            "animate-rise-in pointer-events-auto flex max-w-md items-center gap-3 rounded-xl px-4 py-3 text-sm font-medium shadow-lg",
            t.tone === "error" ? "bg-bad text-white" : "surface-deep ring-1 ring-white/10",
          )}
        >
          {t.tone === "error" ? <CircleAlert className="size-4 shrink-0" aria-hidden /> : <Check className="size-4 shrink-0 text-accent-400" aria-hidden />}
          <span>{t.text}</span>
          {t.href && (
            <Link href={t.href} className="shrink-0 font-bold text-accent-400 underline-offset-2 hover:underline">
              {t.hrefLabel ?? "Abrir"}
            </Link>
          )}
        </div>
      ))}
    </div>
  );
}
