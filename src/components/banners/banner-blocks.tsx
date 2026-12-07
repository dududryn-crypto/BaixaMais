import type { PublicBanner } from "@/services/banners/banners";
import { cn } from "@/lib/utils/format";
import { BannerLink } from "./banner-link";

function Img({ b, className }: { b: PublicBanner; className: string }) {
  return (
    <picture>
      {b.imageMobile && <source media="(max-width: 639px)" srcSet={b.imageMobile} />}
      <img src={b.image} alt={b.alt} loading="lazy" className={className} />
    </picture>
  );
}

/** Faixa de até 3 banners abaixo do carrossel (rolagem horizontal no celular). */
export function BannerStrip({ banners }: { banners: PublicBanner[] }) {
  if (banners.length === 0) return null;
  const list = banners.slice(0, 3);
  return (
    <section aria-label="Promoções em destaque" className="-mx-3 mb-6 overflow-x-auto px-3 [scrollbar-width:none] sm:mx-0 sm:px-0">
      <ul className={cn("flex gap-2.5 sm:grid", list.length === 1 ? "sm:grid-cols-1" : list.length === 2 ? "sm:grid-cols-2" : "sm:grid-cols-3")}>
        {list.map((b) => (
          <li key={b.id} className="w-[78%] shrink-0 sm:w-auto">
            <BannerLink id={b.id} href={b.href} external={b.external} sponsored={b.sponsored} label={b.title} className="relative block overflow-hidden rounded-xl bg-slate-100 transition-opacity hover:opacity-95">
              <Img b={b} className="block aspect-[8/3] w-full object-cover" />
              {b.sponsored && <span className="absolute right-1.5 top-1.5 rounded bg-ink/70 px-1.5 py-0.5 text-[0.62rem] font-semibold text-white">Publicidade</span>}
            </BannerLink>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Banner da coluna lateral do feed (só telas grandes). */
export function SidebarBanners({ banners }: { banners: PublicBanner[] }) {
  if (banners.length === 0) return null;
  return (
    <div className="mt-6 hidden space-y-3 lg:block">
      {banners.slice(0, 2).map((b) => (
        <BannerLink key={b.id} id={b.id} href={b.href} external={b.external} sponsored={b.sponsored} label={b.title} className="relative block overflow-hidden rounded-xl bg-slate-100 transition-opacity hover:opacity-95">
          <Img b={b} className="block aspect-[4/5] w-full object-cover" />
          {b.sponsored && <span className="absolute right-1.5 top-1.5 rounded bg-ink/70 px-1.5 py-0.5 text-[0.62rem] font-semibold text-white">Publicidade</span>}
        </BannerLink>
      ))}
    </div>
  );
}
