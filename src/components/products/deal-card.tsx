import Link from "next/link";
import { storeDisplayName } from "@/lib/store-name";
import { StoreBadge } from "@/components/products/store-badge";
import { Store } from "lucide-react";
import type { PublicDeal } from "@/services/products/deals";
import { formatBRL } from "@/lib/utils/money";
import { timeAgo, cn } from "@/lib/utils/format";
import { PLATFORM_LABEL } from "@/services/integrations/registry";
import { ProductImage } from "./product-image";

export { ProductImage };

export function DiscountTag({ value, size = "md" }: { value: number | null; size?: "sm" | "md" | "lg" }) {
  if (value === null || value < 1) return null;
  const cls = size === "lg" ? "text-xl" : size === "sm" ? "text-xs" : "text-sm";
  return <span className={cn("price-tag tabular", cls)}><span className="sr-only">menos </span>{Math.round(value)}%</span>;
}

export function DemoBadge() {
  return (
    <span className="inline-flex items-center rounded-md border border-dashed border-brand-400 bg-brand-50 px-1.5 py-0.5 text-[0.7rem] font-bold text-brand-700">
      Demonstração
    </span>
  );
}

export function DealCard({ deal, priority = false, variant = "grid" }: { deal: PublicDeal; priority?: boolean; variant?: "grid" | "wide" }) {
  const discount = deal.discountPercentage ? Number(deal.discountPercentage) : null;
  const store = storeDisplayName({ affiliateLink: deal.affiliateLink, storeName: deal.store?.name, fallback: PLATFORM_LABEL[deal.product.platform] });
  return (
    <article
      className={cn(
        "group relative flex overflow-hidden rounded-[var(--radius-card)] border border-line bg-surface shadow-card transition-shadow hover:shadow-lift",
        variant === "wide" ? "flex-row" : "flex-col",
      )}
    >
      <div className={cn("relative shrink-0 bg-white", variant === "wide" ? "w-36 sm:w-44" : "aspect-[4/3] w-full")}>
        <div className="absolute inset-0 p-5">
          <ProductImage src={deal.product.imageUrl} alt="" className={priority ? "" : ""} />
        </div>
        <div className="absolute left-3 top-3 flex flex-col items-start gap-1.5">
          <DiscountTag value={discount} />
          {deal.isDemo && <DemoBadge />}
        </div>
      </div>
      <div className="flex flex-1 flex-col gap-2 border-line p-4 sm:p-5 [border-top-width:1px]">
        <div className="flex items-center gap-1.5 text-xs text-muted">
          <Store className="size-3.5" aria-hidden />
          <StoreBadge name={store} />
          <span aria-hidden className="text-line">|</span>
          <time dateTime={deal.publishedAt?.toISOString()}>{timeAgo(deal.publishedAt)}</time>
        </div>
        <h3 className="line-clamp-2 font-sans text-[0.95rem] font-semibold leading-snug tracking-normal text-ink">
          <Link href={`/ofertas/${deal.slug}`} className="after:absolute after:inset-0 focus-visible:outline-none">
            {deal.title}
          </Link>
        </h3>
        <div className="mt-auto pt-1">
          {deal.originalPrice && <p className="tabular text-xs text-muted line-through">{formatBRL(deal.originalPrice.toString())}</p>}
          <div className="flex items-end justify-between gap-3">
            <p className="tabular font-display text-2xl font-extrabold leading-none text-ink">{formatBRL(deal.promotionalPrice.toString())}</p>
            <span className="relative z-10 text-sm font-semibold text-brand-700 group-hover:underline">Ver oferta</span>
          </div>
          {deal.availability === "PRICE_CHANGED" && <p className="mt-2 text-xs font-medium text-warn">Preço atualizado pela loja</p>}
          {deal.availability === "CHECK_PENDING" && <p className="mt-2 text-xs font-medium text-muted">Verificando disponibilidade</p>}
        </div>
      </div>
    </article>
  );
}

export function DealGrid({ deals }: { deals: PublicDeal[] }) {
  return (
    <div className="grid grid-cols-1 gap-4 min-[480px]:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
      {deals.map((d, i) => (
        <DealCard key={d.id} deal={d} priority={i < 4} />
      ))}
    </div>
  );
}
