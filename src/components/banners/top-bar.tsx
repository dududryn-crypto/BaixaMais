import { activeBanners } from "@/services/banners/banners";
import { BannerLink } from "./banner-link";

/** Faixa fina no topo de todas as páginas (posição "Faixa do topo" em Admin → Banners). */
export async function TopBarBanner() {
  const [b] = await activeBanners("TOP_BAR", 1);
  if (!b) return null;
  return (
    <div className="relative w-full overflow-hidden bg-brand-950">
      <BannerLink id={b.id} href={b.href} external={b.external} sponsored={b.sponsored} label={b.alt || b.title} className="block">
        <picture>
          {b.imageMobile && <source media="(max-width: 640px)" srcSet={b.imageMobile} />}
          <img src={b.image} alt={b.alt || b.title} className="mx-auto block h-9 w-full object-cover sm:h-10" />
        </picture>
      </BannerLink>
      {b.sponsored && (
        <span className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 rounded bg-black/45 px-1.5 py-0.5 text-[0.6rem] font-semibold text-white">Publicidade</span>
      )}
    </div>
  );
}
