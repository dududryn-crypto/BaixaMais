import { OfferCardSkeleton } from "@/components/feed/offer-card";

/** Esqueleto exibido enquanto o feed carrega (troca de aba, filtro ou página). */
export default function Loading() {
  return (
    <div className="mx-auto max-w-7xl px-3 pb-14 pt-5 sm:px-6 sm:pt-6" aria-busy="true" aria-label="Carregando ofertas">
      <div className="mb-5 h-8 w-56 animate-pulse rounded-lg bg-slate-100" />
      <div className="lg:grid lg:grid-cols-[15rem_minmax(0,1fr)] lg:gap-8">
        <div className="hidden space-y-3 lg:block">
          {Array.from({ length: 6 }, (_, i) => (
            <div key={i} className="h-4 animate-pulse rounded bg-slate-100" style={{ width: `${60 + ((i * 17) % 35)}%` }} />
          ))}
        </div>
        <div>
          <div className="flex gap-2">
            {Array.from({ length: 5 }, (_, i) => (
              <div key={i} className="h-9 w-24 animate-pulse rounded-full bg-slate-100" />
            ))}
          </div>
          <div className="mt-7 grid grid-cols-2 gap-2.5 sm:gap-3 md:grid-cols-3 xl:grid-cols-4">
            {Array.from({ length: 8 }, (_, i) => (
              <OfferCardSkeleton key={i} />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
