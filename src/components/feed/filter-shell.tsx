"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { SlidersHorizontal, X } from "lucide-react";
import { cn } from "@/lib/utils/format";

const OPEN_EVENT = "faisca:open-filters";

/** Botão "Filtros" (celular/tablet): abre a gaveta de filtros da página. */
export function FilterOpenButton({ activeCount }: { activeCount: number }) {
  return (
    <button
      type="button"
      onClick={() => window.dispatchEvent(new Event(OPEN_EVENT))}
      className="inline-flex h-9 shrink-0 items-center gap-2 rounded-full border border-line bg-white px-3.5 text-sm font-semibold text-ink hover:border-brand-400 lg:hidden"
    >
      <SlidersHorizontal className="size-4" aria-hidden />
      Filtros
      {activeCount > 0 && <span className="tabular grid size-5 place-items-center rounded-full bg-brand-500 text-[0.7rem] text-white">{activeCount}</span>}
    </button>
  );
}

/**
 * Envolve o formulário de filtros (GET, funciona sem JS):
 * - telas grandes: barra lateral fixa; mudanças aplicam na hora;
 * - celular/tablet: gaveta aberta pelo botão "Filtros"; aplica no botão "Ver ofertas".
 */
export function FilterShell({ children, action }: { children: ReactNode; action: string }) {
  const [open, setOpen] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);

  useEffect(() => {
    const onOpen = () => setOpen(true);
    window.addEventListener(OPEN_EVENT, onOpen);
    return () => window.removeEventListener(OPEN_EVENT, onOpen);
  }, []);

  useEffect(() => {
    document.documentElement.style.overflow = open ? "hidden" : "";
    return () => {
      document.documentElement.style.overflow = "";
    };
  }, [open]);

  const isDesktop = () => window.matchMedia("(min-width: 1024px)").matches;

  return (
    <>
      {open && <div className="fixed inset-0 z-[55] bg-ink/40 lg:hidden" onClick={() => setOpen(false)} aria-hidden />}

      <form
        ref={formRef}
        action={action}
        method="get"
        aria-label="Filtros"
        onChange={(e) => {
          const t = e.target as HTMLInputElement;
          // No desktop, opções aplicam na hora; campos de preço esperam Enter ou "Aplicar"
          if (isDesktop() && t.type !== "text" && t.inputMode !== "decimal") formRef.current?.requestSubmit();
        }}
        onSubmit={(e) => {
          // Remove campos vazios da URL
          const f = e.currentTarget;
          for (const el of Array.from(f.elements) as HTMLInputElement[]) {
            if (el.name && !el.value && el.type !== "radio" && el.type !== "checkbox") el.disabled = true;
          }
          setTimeout(() => {
            for (const el of Array.from(f.elements) as HTMLInputElement[]) el.disabled = false;
          }, 0);
          setOpen(false);
        }}
        className={cn(
          "lg:static lg:block lg:max-h-none lg:w-auto lg:translate-y-0 lg:overflow-visible lg:rounded-none lg:bg-transparent lg:p-0",
          open ? "fixed inset-x-0 bottom-0 z-[60] flex max-h-[88vh] flex-col overflow-y-auto rounded-t-2xl bg-white p-4 pb-0" : "hidden",
        )}
      >
        <div className="mb-3 flex items-center justify-between lg:hidden">
          <span className="font-display text-lg font-extrabold">Filtros</span>
          <button type="button" onClick={() => setOpen(false)} className="grid size-9 place-items-center rounded-full hover:bg-slate-100" aria-label="Fechar filtros">
            <X className="size-5" aria-hidden />
          </button>
        </div>
        {children}
        <div className="sticky bottom-0 -mx-4 mt-4 border-t border-line bg-white p-4 lg:hidden">
          <button type="submit" className="h-11 w-full rounded-full bg-brand-500 font-semibold text-white hover:bg-brand-500">
            Ver ofertas
          </button>
        </div>
      </form>
    </>
  );
}
