"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import type { PublicBanner } from "@/services/banners/banners";
import { cn } from "@/lib/utils/format";
import { BannerLink } from "./banner-link";

/**
 * Carrossel do topo da home. Arrastar no celular (scroll-snap nativo), setas e pontos no
 * desktop, troca automática a cada 6 s que pausa ao passar o mouse/focar e é desligada
 * para quem prefere menos movimento.
 */
export function BannerCarousel({ banners }: { banners: PublicBanner[] }) {
  const track = useRef<HTMLDivElement>(null);
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const count = banners.length;

  const go = useCallback(
    (i: number) => {
      const el = track.current;
      if (!el || count === 0) return;
      const next = (i + count) % count;
      el.scrollTo({ left: next * el.clientWidth, behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
    },
    [count],
  );

  // Índice atual a partir da rolagem (também cobre o arraste com o dedo)
  useEffect(() => {
    const el = track.current;
    if (!el) return;
    const onScroll = () => setIndex(Math.round(el.scrollLeft / Math.max(1, el.clientWidth)));
    el.addEventListener("scroll", onScroll, { passive: true });
    return () => el.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    if (count < 2 || paused || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const t = setInterval(() => go(index + 1), 6000);
    return () => clearInterval(t);
  }, [count, paused, index, go]);

  if (count === 0) return null;
  return (
    <section
      aria-roledescription="carrossel"
      aria-label="Destaques"
      className="group relative mb-6 overflow-hidden rounded-xl bg-slate-100"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocusCapture={() => setPaused(true)}
      onBlurCapture={() => setPaused(false)}
    >
      <div ref={track} className="flex snap-x snap-mandatory overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {banners.map((b, i) => (
          <div key={b.id} className="relative w-full shrink-0 snap-start" role="group" aria-roledescription="slide" aria-label={`${i + 1} de ${count}`}>
            <BannerLink id={b.id} href={b.href} external={b.external} sponsored={b.sponsored} label={b.title} className="block focus-visible:outline-offset-[-4px]">
              <picture>
                {b.imageMobile && <source media="(max-width: 639px)" srcSet={b.imageMobile} />}
                <img src={b.image} alt={b.alt} className={cn("block w-full object-cover", b.imageMobile ? "aspect-[8/5] sm:aspect-[4/1]" : "aspect-[5/2] sm:aspect-[4/1]")} loading={i === 0 ? "eager" : "lazy"} fetchPriority={i === 0 ? "high" : "auto"} />
              </picture>
              {b.sponsored && <span className="absolute right-2 top-2 rounded bg-ink/70 px-1.5 py-0.5 text-[0.65rem] font-semibold text-white">Publicidade</span>}
            </BannerLink>
          </div>
        ))}
      </div>
      {count > 1 && (
        <>
          <button type="button" onClick={() => go(index - 1)} aria-label="Banner anterior" className="absolute left-2 top-1/2 hidden size-9 -translate-y-1/2 place-items-center rounded-full bg-white/90 text-ink opacity-0 transition-opacity hover:bg-white focus-visible:opacity-100 group-hover:opacity-100 sm:grid">
            <ChevronLeft className="size-5" aria-hidden />
          </button>
          <button type="button" onClick={() => go(index + 1)} aria-label="Próximo banner" className="absolute right-2 top-1/2 hidden size-9 -translate-y-1/2 place-items-center rounded-full bg-white/90 text-ink opacity-0 transition-opacity hover:bg-white focus-visible:opacity-100 group-hover:opacity-100 sm:grid">
            <ChevronRight className="size-5" aria-hidden />
          </button>
          <div className="absolute inset-x-0 bottom-2 flex justify-center gap-1.5">
            {banners.map((b, i) => (
              <button key={b.id} type="button" onClick={() => go(i)} aria-label={`Ir para o banner ${i + 1}`} aria-current={i === index} className={cn("h-1.5 rounded-full transition-all", i === index ? "w-5 bg-white" : "w-1.5 bg-white/60 hover:bg-white/80")} />
            ))}
          </div>
        </>
      )}
    </section>
  );
}
