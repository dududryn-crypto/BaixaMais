import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { STORE_PROFILES } from "@/lib/store-name";
import { StoreLogo } from "@/components/products/store-badge";
import { cn } from "@/lib/utils/format";

/** "Lojas em destaque": as lojas parceiras, em lista (com logo) ou em etiquetas. */
export function FeaturedStores({ variant = "list", exclude, className }: { variant?: "list" | "pills" | "grid"; exclude?: string; className?: string }) {
  const stores = STORE_PROFILES.filter((s) => s.slug !== exclude);
  return (
    <section className={className} aria-labelledby="lojas-destaque">
      <div className={cn(variant === "list" && "rounded-2xl border border-line bg-surface px-4 py-3.5", variant === "grid" && "mb-1")}>
        <h2 id="lojas-destaque" className="font-display text-lg font-extrabold text-ink">Lojas em destaque</h2>
        <p className="text-xs text-muted">As lojas parceiras com que trabalhamos</p>
      </div>
      {variant === "list" || variant === "grid" ? (
        <ul className={cn("mt-2.5", variant === "grid" ? "grid grid-cols-2 gap-2.5 lg:grid-cols-4" : "space-y-2.5")}>
          {stores.map((s) => (
            <li key={s.slug}>
              <Link href={`/lojas/${s.slug}`} className="flex items-center gap-3 rounded-2xl border border-line bg-surface px-4 py-3 transition-colors hover:border-brand-300">
                <StoreLogo name={s.name} slug={s.slug} />
                <span className="min-w-0 flex-1">
                  <span className="block text-xs text-muted">Ofertas e cupons</span>
                  <span className="block truncate font-bold text-ink">{s.fullName}</span>
                </span>
                <ChevronRight className="size-5 shrink-0 text-brand-500" aria-hidden />
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <ul className="mt-3 flex flex-wrap gap-2">
          {stores.map((s) => (
            <li key={s.slug}>
              <Link href={`/lojas/${s.slug}`} className="inline-flex h-8 items-center rounded-full border border-line bg-white px-3 text-sm text-ink-soft hover:border-brand-400 hover:text-ink">
                {s.fullName}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
