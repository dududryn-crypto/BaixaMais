"use client";

import { useState } from "react";
import { cn } from "@/lib/utils/format";

const PLACEHOLDER = "/images/placeholder.svg";

/** Imagem de produto com fallback: se a URL falhar (ex.: removida na loja), mostra o placeholder. */
export function ProductImage({ src, alt, className }: { src: string | null | undefined; alt: string; className?: string }) {
  const [failed, setFailed] = useState(false);
  return (
    <img
      src={!src || failed ? PLACEHOLDER : src}
      alt={alt}
      loading="lazy"
      decoding="async"
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={cn("h-full w-full object-contain mix-blend-multiply", className)}
    />
  );
}

/** Galeria da página da oferta: imagem grande + miniaturas. */
export function ProductGallery({ images, alt, dimmed }: { images: string[]; alt: string; dimmed?: boolean }) {
  const [active, setActive] = useState(0);
  const list = images.length ? images : [PLACEHOLDER];
  return (
    <div>
      <div className="relative aspect-square overflow-hidden rounded-lg border border-line-soft bg-white p-4 sm:aspect-[4/3.4] sm:p-6">
        <ProductImage src={list[active]} alt={alt} className={dimmed ? "opacity-60 grayscale" : ""} />
      </div>
      {list.length > 1 && (
        <ul className="mt-3 flex gap-2 overflow-x-auto pb-1" aria-label="Mais imagens">
          {list.map((src, i) => (
            <li key={src} className="shrink-0">
              <button
                type="button"
                onClick={() => setActive(i)}
                aria-label={`Imagem ${i + 1}`}
                aria-current={i === active ? "true" : undefined}
                className={cn("size-14 overflow-hidden rounded-md border bg-white p-1", i === active ? "border-brand-500 ring-2 ring-brand-500/30" : "border-line hover:border-ink/30")}
              >
                <ProductImage src={src} alt="" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
