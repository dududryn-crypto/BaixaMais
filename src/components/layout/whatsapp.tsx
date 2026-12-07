import { cn } from "@/lib/utils/format";
import { siteConfig } from "@/config/site";

export function WhatsAppIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden fill="currentColor">
      <path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2Zm0 18.2a8.2 8.2 0 0 1-4.2-1.2l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2Zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8-.2-.1-.4-.1-.6.1l-.8 1c-.1.2-.3.2-.5.1a6.7 6.7 0 0 1-3.3-2.9c-.2-.4.2-.4.7-1.3.1-.2 0-.3 0-.4l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5a1 1 0 0 0-.7.3 3 3 0 0 0-.9 2.2 5.2 5.2 0 0 0 1.1 2.8 11.9 11.9 0 0 0 4.6 4c1.7.7 2.3.8 3.2.7.5-.1 1.5-.6 1.8-1.2.2-.6.2-1.1.1-1.2l-.4-.2Z" />
    </svg>
  );
}

/** Faixa "Entrar no grupo" (página da oferta e outras). */
export function WhatsAppGroupCta({ url, className }: { url: string; className?: string }) {
  if (!url) return null;
  return (
    <section className={cn("flex flex-col gap-3 rounded-2xl border border-[#cfe9da] bg-[#eefaf3] px-4 py-4 sm:flex-row sm:items-center sm:px-5", className)}>
      <span className="grid size-11 shrink-0 place-items-center rounded-full bg-[#25D366] text-white">
        <WhatsAppIcon className="size-6" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="font-display text-base font-bold text-ink">As melhores ofertas da {siteConfig.name} no WhatsApp</p>
        <p className="text-sm text-ink-soft">Receba as promoções no celular antes que acabem.</p>
      </div>
      <a href={url} target="_blank" rel="noopener" className="inline-flex h-11 shrink-0 items-center justify-center gap-2 rounded-xl bg-[#25D366] px-5 text-sm font-bold text-white shadow-sm transition-colors hover:bg-[#1ebe5b]">
        <WhatsAppIcon className="size-4" /> Entrar no grupo
      </a>
    </section>
  );
}

/** Bolinha flutuante do WhatsApp no canto da tela. */
export function WhatsAppBubble({ url }: { url: string }) {
  if (!url) return null;
  return (
    <a
      href={url}
      target="_blank"
      rel="noopener"
      aria-label="Entrar no grupo de ofertas do WhatsApp"
      title="Entrar no grupo de ofertas do WhatsApp"
      className="group fixed bottom-5 right-5 z-50 flex items-center gap-2 sm:bottom-6 sm:right-6"
    >
      <span className="pointer-events-none hidden translate-x-2 rounded-full bg-white px-3 py-1.5 text-sm font-semibold text-ink opacity-0 shadow-lg ring-1 ring-line transition-all group-hover:translate-x-0 group-hover:opacity-100 sm:block">
        Grupo de ofertas
      </span>
      <span className="relative grid size-14 place-items-center rounded-full bg-[#25D366] text-white shadow-[0_10px_25px_-8px_rgb(37_211_102/0.8)] transition-transform group-hover:scale-105">
        <span className="absolute inset-0 animate-ping rounded-full bg-[#25D366] opacity-25 motion-reduce:hidden" aria-hidden />
        <WhatsAppIcon className="relative size-7" />
      </span>
    </a>
  );
}

/** Banner grande da página da loja: "As melhores ofertas da <loja> no seu WhatsApp". */
export function WhatsAppStoreBanner({ url, storeName }: { url: string; storeName: string }) {
  if (!url) return null;
  return (
    <a
      href={url}
      target="_blank"
      rel="noopener"
      className="surface-deep group relative flex flex-col items-start gap-5 overflow-hidden rounded-2xl px-6 py-7 sm:flex-row sm:items-center sm:justify-between sm:px-10 sm:py-9"
    >
      <span aria-hidden className="pointer-events-none absolute -right-16 -top-16 size-64 rounded-full bg-[#25D366]/20 blur-3xl" />
      <span className="relative">
        <span className="block font-display text-2xl font-extrabold leading-tight text-white sm:text-[2rem]">
          As melhores ofertas {storeName === "Magazine Luiza" ? "do Magalu" : `da ${storeName}`}
          <br />
          no seu <span className="text-[#25D366]">WhatsApp</span>
        </span>
        <span className="mt-2 block text-sm text-brand-100">Promoções e cupons direto no celular, antes que acabem.</span>
      </span>
      <span className="relative inline-flex h-12 shrink-0 items-center gap-2.5 rounded-full border-2 border-white/80 px-5 font-bold text-white transition-colors group-hover:bg-white group-hover:text-brand-900">
        <WhatsAppIcon className="size-5 text-[#25D366]" /> Entrar no grupo
      </span>
    </a>
  );
}
