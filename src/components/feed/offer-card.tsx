import Link from "next/link";
import { MessageCircle, Ticket, Truck } from "lucide-react";
import { BADGE_INFO, formatPrice, relativeTime, type BadgeKey, type FeedDeal } from "@/lib/feed/types";
import { cn } from "@/lib/utils/format";
import { ProductImage } from "@/components/products/product-image";
import { BuyButton } from "@/components/products/tracking";
import { ReactionButtons } from "@/components/community/reactions";
import { CartButton, WishlistButton } from "@/components/lists/save-buttons";
import { StoreBadge } from "@/components/products/store-badge";

/**
 * Card de oferta do feed. Sem hooks próprios: renderiza no servidor e também dentro do
 * "Carregar mais" (cliente). O card inteiro leva à página da oferta; "Pegar" vai direto à loja.
 */

const BADGE_STYLE: Partial<Record<BadgeKey, string>> = {
  verificada: "bg-good-soft text-[#166534]",
  "menor-preco": "bg-brand-900 text-white",
  cupom: "bg-accent-100 text-[#7a5600]",
  "frete-gratis": "bg-good-soft text-good",
  recente: "bg-brand-50 text-brand-700",
  destaque: "bg-accent-400 text-ink",
  demonstracao: "border border-dashed border-brand-400 bg-white text-brand-700",
};

export function OfferBadge({ badge }: { badge: BadgeKey }) {
  const info = BADGE_INFO[badge];
  return (
    <span title={info.title} className={cn("inline-flex h-5 items-center rounded-full px-2 text-[0.68rem] font-bold", BADGE_STYLE[badge])}>
      {info.label}
    </span>
  );
}

export function OfferCard({ deal, variant = "grid" }: { deal: FeedDeal; variant?: "grid" | "row" }) {
  const href = `/ofertas/${deal.slug}`;
  const shownBadges = deal.badges.filter((b) => b !== "frete-gratis" && b !== "cupom").slice(0, 2);
  const row = variant === "row";
  const live = deal.availability === "ACTIVE" || deal.availability === "PRICE_CHANGED";

  return (
    <article
      className={cn(
        "group relative flex rounded-2xl border border-line/80 bg-surface shadow-card transition-[border-color,box-shadow,transform] duration-200 hover:-translate-y-0.5 hover:border-brand-200 hover:shadow-lift motion-reduce:hover:translate-y-0",
        row ? "gap-3 p-3" : "flex-col p-3",
      )}
    >
      {!row && (
        <div className="mb-2 flex items-center justify-between gap-2 text-[0.72rem]">
          <StoreBadge name={deal.storeName} />
          <time className="shrink-0 text-muted" dateTime={deal.publishedAt ?? undefined}>
            {relativeTime(deal.publishedAt)}
          </time>
        </div>
      )}

      <div className={cn("relative shrink-0 overflow-hidden rounded-lg bg-white", row ? "size-24 sm:size-28" : "aspect-[4/3] w-full")}>
        <div className={row ? "absolute inset-1" : "absolute inset-2"}>
          <ProductImage src={deal.imageUrl} alt="" />
        </div>
        {deal.discount !== null && deal.discount >= 1 && (
          <span className={cn("price-tag tabular absolute bottom-1.5 left-1.5", row ? "text-[0.68rem]" : "text-xs")}><span className="sr-only">menos </span>{deal.discount}%</span>
        )}
        {!row && shownBadges.length > 0 && (
          <div className="absolute left-1.5 top-1.5 flex flex-wrap gap-1">
            {shownBadges.map((b) => (
              <OfferBadge key={b} badge={b} />
            ))}
          </div>
        )}
      </div>

      <div className={cn("flex min-w-0 flex-1 flex-col", row ? "" : "mt-2.5")}>
        {row && (
          <div className="mb-0.5 flex items-center gap-2 text-[0.7rem] text-muted">
            <StoreBadge name={deal.storeName} />
            <span aria-hidden>|</span>
            <time dateTime={deal.publishedAt ?? undefined}>{relativeTime(deal.publishedAt)}</time>
          </div>
        )}
        <h3 className={cn("font-sans font-medium leading-snug tracking-normal text-ink", row ? "line-clamp-2 text-[0.85rem]" : "line-clamp-2 min-h-[2.6em] text-[0.88rem]")}>
          <Link href={href} className="after:absolute after:inset-0 after:rounded-2xl focus-visible:outline-none group-hover:text-brand-700">
            {deal.title}
          </Link>
        </h3>

        <div className="mt-1.5 flex flex-wrap items-baseline gap-x-2">
          <span className={cn("tabular font-display font-extrabold leading-none text-brand-900", row ? "text-lg" : "text-lg sm:text-[1.35rem]")}>{formatPrice(deal.price)}</span>
          {deal.originalPrice && <span className="tabular text-xs text-muted line-through">{formatPrice(deal.originalPrice)}</span>}
        </div>

        {(deal.freeShipping || deal.hasCoupon || (row && shownBadges.length > 0)) && (
          <div className="mt-1.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[0.72rem] font-semibold">
            {row && shownBadges.map((b) => <OfferBadge key={b} badge={b} />)}
            {deal.hasCoupon && (
              <span className="inline-flex items-center gap-1 text-[#7a5600]" title={BADGE_INFO.cupom.title}>
                <Ticket className="size-3.5" aria-hidden /> Cupom
              </span>
            )}
            {deal.freeShipping && (
              <span className="inline-flex items-center gap-1 text-good" title={BADGE_INFO["frete-gratis"].title}>
                <Truck className="size-3.5" aria-hidden /> Frete grátis
              </span>
            )}
          </div>
        )}

        <div className={cn("mt-auto flex items-center justify-between gap-1", row ? "pt-2" : "mt-3 border-t border-line/70 pt-2.5")}>
          <div className="flex min-w-0 items-center gap-0.5">
            <ReactionButtons dealId={deal.id} likes={deal.likes} dislikes={deal.dislikes} />
            <Link href={`${href}#comentarios`} className="relative z-10 inline-flex h-7 items-center gap-1 rounded-full px-1.5 text-xs font-semibold text-ink-soft hover:bg-slate-100" aria-label={`${deal.comments} comentários`}>
              <MessageCircle className="size-3.5" aria-hidden /> {deal.comments}
            </Link>
          </div>
          <div className="flex shrink-0 items-center gap-0.5">
            <WishlistButton dealId={deal.id} />
            <CartButton dealId={deal.id} disabled={!live} />
            {row && deal.affiliateLink && live ? (
              <BuyButton dealId={deal.id} href={deal.affiliateLink} size="md" source="feed" className="relative z-10 ml-1 h-8 rounded-full px-3 text-xs">
                Pegar
              </BuyButton>
            ) : null}
          </div>
        </div>
        {/* No card em grade o botão ocupa a largura toda: cabe em qualquer tamanho de tela */}
        {!row && deal.affiliateLink && live ? (
          <BuyButton dealId={deal.id} href={deal.affiliateLink} size="md" source="feed" className="relative z-10 mt-2.5 h-9 w-full justify-center rounded-xl text-sm">
            Pegar oferta
          </BuyButton>
        ) : null}
      </div>
    </article>
  );
}

export function OfferCardSkeleton({ variant = "grid" }: { variant?: "grid" | "row" }) {
  return (
    <div className={cn("animate-pulse rounded-xl border border-line/80 bg-surface p-3", variant === "row" ? "flex gap-3" : "")} aria-hidden>
      <div className={variant === "row" ? "size-24 rounded-lg bg-slate-100" : "aspect-[4/3] rounded-lg bg-slate-100"} />
      <div className={cn("space-y-2", variant === "row" ? "flex-1" : "mt-3")}>
        <div className="h-3 w-4/5 rounded bg-slate-100" />
        <div className="h-3 w-3/5 rounded bg-slate-100" />
        <div className="h-5 w-2/5 rounded bg-slate-200" />
      </div>
    </div>
  );
}
