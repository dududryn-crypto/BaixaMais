"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { StoreLogo } from "@/components/products/store-badge";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ChevronDown, Menu, X } from "lucide-react";
import { cn } from "@/lib/utils/format";

export type NavCategory = { name: string; slug: string; count: number; children: Array<{ name: string; slug: string; count: number }> };
export type NavStore = { name: string; slug: string; count: number; domain?: string };
export type QuickLink = { href: string; label: string };

/** Fecha ao clicar fora, ao apertar Esc e ao trocar de página. */
function useDismiss(open: boolean, close: () => void) {
  const ref = useRef<HTMLDivElement>(null);
  const pathname = usePathname();
  useEffect(() => close(), [pathname]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) close();
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close();
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open, close]);
  return ref;
}

export function NavDropdown({ label, children, wide = false, medium = false, onBrand = false }: { label: string; children: ReactNode; wide?: boolean; medium?: boolean; onBrand?: boolean }) {
  const [open, setOpen] = useState(false);
  const ref = useDismiss(open, () => setOpen(false));
  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className={cn(
          "inline-flex h-9 items-center gap-1 rounded-full px-3 text-sm font-semibold transition-colors",
          onBrand ? (open ? "bg-white text-brand-900" : "text-white hover:bg-white/10") : open ? "bg-brand-50 text-brand-700" : "text-ink-soft hover:bg-slate-100 hover:text-ink",
        )}
      >
        {label}
        <ChevronDown className={cn("size-4 transition-transform", open && "rotate-180")} aria-hidden />
      </button>
      {open && (
        <div
          onClick={(e) => (e.target as HTMLElement).closest("a") && setOpen(false)}
          className={cn("animate-rise-in absolute left-0 top-full z-50 mt-1 rounded-xl border border-line bg-white p-4 shadow-lift", wide ? "w-[min(56rem,calc(100vw-3rem))]" : medium ? "w-[min(32rem,calc(100vw-3rem))]" : "w-72")}
        >
          {children}
        </div>
      )}
    </div>
  );
}

export function CategoryMegaMenu({ categories }: { categories: NavCategory[] }) {
  if (categories.length === 0) return <p className="text-sm text-muted">Nenhuma categoria cadastrada ainda.</p>;
  return (
    <div>
      <div className="grid gap-x-6 gap-y-4 sm:grid-cols-2 lg:grid-cols-4">
        {categories.map((c) => (
          <div key={c.slug} className="min-w-0">
            <Link href={`/categorias/${c.slug}`} className="flex items-baseline justify-between gap-2 text-sm font-bold text-ink hover:text-brand-700">
              <span className="truncate">{c.name}</span>
              <span className="tabular text-xs font-medium text-muted">{c.count}</span>
            </Link>
            {c.children.length > 0 && (
              <ul className="mt-1.5 space-y-1">
                {c.children.slice(0, 6).map((s) => (
                  <li key={s.slug}>
                    <Link href={`/categorias/${s.slug}`} className="block truncate text-sm text-ink-soft hover:text-brand-700">
                      {s.name}
                    </Link>
                  </li>
                ))}
                {c.children.length > 6 && (
                  <li>
                    <Link href={`/categorias/${c.slug}`} className="text-xs font-semibold text-brand-700 hover:underline">
                      + {c.children.length - 6} subcategorias
                    </Link>
                  </li>
                )}
              </ul>
            )}
          </div>
        ))}
      </div>
      <div className="mt-4 border-t border-line-soft pt-3">
        <Link href="/categorias" className="text-sm font-semibold text-brand-700 hover:underline">
          Ver todas as categorias
        </Link>
      </div>
    </div>
  );
}

export function StoreMenu({ stores }: { stores: NavStore[] }) {
  if (stores.length === 0) return <p className="text-sm text-muted">Nenhuma loja com ofertas no ar.</p>;
  return (
    <ul className="grid gap-1 sm:grid-cols-2">
      {stores.map((s) => (
        <li key={s.slug}>
          <Link href={`/lojas/${s.slug}`} className="flex items-center gap-3 rounded-xl px-2 py-2 hover:bg-slate-100">
            <StoreLogo name={s.name} slug={s.slug} />
            <span className="min-w-0">
              <span className="block truncate text-sm font-bold text-ink">{s.name}</span>
              <span className="block truncate text-xs text-muted">
                {s.domain ?? ""}
                {s.domain && " · "}
                {s.count === 0 ? "em breve" : `${s.count} ${s.count === 1 ? "oferta" : "ofertas"}`}
              </span>
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

/** Menu lateral do celular: categorias com subcategorias, lojas e atalhos. */
export function MobileMenu({ categories, stores, quick, account }: { categories: NavCategory[]; stores: NavStore[]; quick: QuickLink[]; account: QuickLink }) {
  const [open, setOpen] = useState(false);
  const [expanded, setExpanded] = useState<string | null>(null);
  const ref = useDismiss(open, () => setOpen(false));
  useEffect(() => {
    document.documentElement.style.overflow = open ? "hidden" : "";
    return () => {
      document.documentElement.style.overflow = "";
    };
  }, [open]);

  return (
    <div className="lg:hidden">
      <button type="button" onClick={() => setOpen(true)} className="grid size-10 place-items-center rounded-full text-white hover:bg-white/10" aria-label="Abrir menu" aria-expanded={open}>
        <Menu className="size-5" aria-hidden />
      </button>
      {open && (
        <div className="fixed inset-0 z-[60] bg-ink/40" role="dialog" aria-modal="true" aria-label="Menu">
          <div ref={ref} className="flex h-full w-[min(22rem,88vw)] flex-col overflow-y-auto bg-white" onClick={(e) => (e.target as HTMLElement).closest("a") && setOpen(false)}>
            <div className="flex h-14 items-center justify-between border-b border-line px-4">
              <span className="font-display text-lg font-extrabold">Menu</span>
              <button type="button" onClick={() => setOpen(false)} className="grid size-10 place-items-center rounded-full hover:bg-slate-100" aria-label="Fechar menu">
                <X className="size-5" aria-hidden />
              </button>
            </div>
            <nav className="space-y-6 p-4" aria-label="Navegação">
              <ul className="space-y-0.5">
                {quick.map((l) => (
                  <li key={l.href}>
                    <Link href={l.href} className="block rounded-lg px-2 py-2 text-[0.95rem] font-semibold text-ink hover:bg-slate-100">
                      {l.label}
                    </Link>
                  </li>
                ))}
              </ul>
              <div>
                <p className="mb-1 px-2 text-sm font-bold text-muted">Categorias</p>
                <ul className="space-y-0.5">
                  {categories.map((c) => (
                    <li key={c.slug}>
                      <div className="flex items-center">
                        <Link href={`/categorias/${c.slug}`} className="flex-1 rounded-lg px-2 py-2 text-ink hover:bg-slate-100">
                          {c.name}
                        </Link>
                        {c.children.length > 0 && (
                          <button
                            type="button"
                            onClick={() => setExpanded(expanded === c.slug ? null : c.slug)}
                            className="grid size-9 place-items-center rounded-full text-muted hover:bg-slate-100"
                            aria-label={`Subcategorias de ${c.name}`}
                            aria-expanded={expanded === c.slug}
                          >
                            <ChevronDown className={cn("size-4 transition-transform", expanded === c.slug && "rotate-180")} aria-hidden />
                          </button>
                        )}
                      </div>
                      {expanded === c.slug && (
                        <ul className="mb-1 ml-3 border-l border-line pl-2">
                          {c.children.map((s) => (
                            <li key={s.slug}>
                              <Link href={`/categorias/${s.slug}`} className="block rounded-lg px-2 py-1.5 text-sm text-ink-soft hover:bg-slate-100">
                                {s.name}
                              </Link>
                            </li>
                          ))}
                        </ul>
                      )}
                    </li>
                  ))}
                </ul>
              </div>
              {stores.length > 0 && (
                <div>
                  <p className="mb-1 px-2 text-sm font-bold text-muted">Lojas</p>
                  <StoreMenu stores={stores} />
                </div>
              )}
              <Link href={account.href} className="block rounded-lg border border-line px-3 py-2.5 text-center text-sm font-semibold hover:bg-slate-50">
                {account.label}
              </Link>
            </nav>
          </div>
        </div>
      )}
    </div>
  );
}
