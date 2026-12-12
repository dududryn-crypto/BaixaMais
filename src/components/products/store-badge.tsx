"use client";

import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils/format";

/**
 * Selo e logo das lojas.
 * Se existir o logo oficial em public/images/lojas/<arquivo>.png, mostra a imagem;
 * senão, mostra o nome (selo) ou a inicial (círculo) na cor da loja — nunca um ícone quebrado.
 */
const STORES: Record<string, { file: string; className: string; initial: string }> = {
  "Mercado Livre": { file: "mercado-livre", className: "bg-[#FFE600] text-[#2D3277]", initial: "ML" },
  Amazon: { file: "amazon", className: "bg-[#131921] text-white", initial: "a" },
  Shopee: { file: "shopee", className: "bg-[#EE4D2D] text-white", initial: "S" },
  Magalu: { file: "magalu", className: "bg-[#0086FF] text-white", initial: "M" },
};
const BY_SLUG: Record<string, string> = { "mercado-livre": "Mercado Livre", amazon: "Amazon", shopee: "Shopee", magalu: "Magalu" };

/** Logo enviado em Admin → Lojas (ou arquivo em public/images/lojas). 404 = sem logo → selo/inicial. */
function logoSrc(slug: string) {
  return `/api/stores/${slug}/logo`;
}

function storeInfo(nameOrSlug: string) {
  return STORES[nameOrSlug] ?? STORES[BY_SLUG[nameOrSlug] ?? ""];
}

/** Carrega o logo só se o arquivo existir (inclusive quando a falha acontece antes da hidratação). */
function useLogo(file: string | undefined) {
  const ref = useRef<HTMLImageElement>(null);
  const [ok, setOk] = useState<boolean | null>(null);
  useEffect(() => {
    const img = ref.current;
    if (img && img.complete) setOk(img.naturalWidth > 0);
  }, [file]);
  return {
    ref,
    visible: Boolean(file) && ok !== false,
    props: { onLoad: () => setOk(true), onError: () => setOk(false), style: ok ? undefined : { opacity: 0 } as const },
    loaded: ok === true,
  };
}

export function StoreBadge({ name, size = "sm", className }: { name: string; size?: "sm" | "md"; className?: string }) {
  const store = storeInfo(name);
  const logo = useLogo(store?.file);
  const src = store ? logoSrc(store.file) : "";
  const text = (
    <span
      title={name}
      className={cn(
        "inline-flex shrink-0 items-center whitespace-nowrap rounded-md font-bold leading-none",
        size === "md" ? "h-7 px-2.5 text-xs" : "h-5 px-1.5 text-[0.68rem]",
        store?.className ?? "bg-slate-100 text-ink-soft",
        className,
      )}
    >
      {name}
    </span>
  );
  if (!store || !logo.visible) return text;
  return (
    <span className="relative inline-flex shrink-0 items-center">
      {!logo.loaded && text}
      <img
        ref={logo.ref}
        src={src}
        alt={name}
        title={name}
        {...logo.props}
        className={cn("w-auto object-contain", logo.loaded ? "" : "absolute inset-0", size === "md" ? "h-7" : "h-5")}
      />
    </span>
  );
}

/** Logo redondo da loja (menu "Lojas"). */
export function StoreLogo({ name, slug, size = "md", className }: { name: string; slug?: string; size?: "md" | "lg"; className?: string }) {
  const store = storeInfo(slug ?? name) ?? storeInfo(name);
  const logoSlug = store?.file ?? slug;
  const logo = useLogo(logoSlug);
  return (
    <span className={cn("relative grid shrink-0 place-items-center overflow-hidden rounded-full border border-line-soft font-extrabold", size === "lg" ? "size-16 text-lg sm:size-[4.5rem]" : "size-11 text-sm", store?.className ?? "bg-brand-50 text-brand-700", className)}>
      {!logo.loaded && <span aria-hidden>{store?.initial ?? name.slice(0, 1).toUpperCase()}</span>}
      {logoSlug && logo.visible && (
        <img ref={logo.ref} src={logoSrc(logoSlug)} alt="" {...logo.props} className={cn("absolute inset-0 h-full w-full bg-white object-contain p-1.5", !logo.loaded && "opacity-0")} />
      )}
    </span>
  );
}
