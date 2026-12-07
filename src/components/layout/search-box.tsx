"use client";

import { useEffect, useId, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Search, Tag, LayoutGrid, Loader2, X } from "lucide-react";
import { formatPrice } from "@/lib/feed/types";

type Suggest = {
  deals: Array<{ slug: string; title: string; price: string; imageUrl: string | null }>;
  categories: Array<{ name: string; slug: string }>;
  tags: Array<{ name: string; slug: string }>;
};
type Item = { key: string; href: string; label: string; kind: "deal" | "category" | "tag" | "search"; price?: string; imageUrl?: string | null };

/**
 * Busca do cabeçalho com sugestões reais (ofertas no ar, categorias e tags).
 * Sem JavaScript, continua sendo um formulário GET para /busca.
 * Teclado: ↑/↓ navega, Enter abre, Esc fecha.
 */
export function SearchBox({ defaultValue = "", autoFocus = false, onNavigate }: { defaultValue?: string; autoFocus?: boolean; onNavigate?: () => void }) {
  const router = useRouter();
  const listId = useId();
  const [q, setQ] = useState(defaultValue);
  const [data, setData] = useState<Suggest | null>(null);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [active, setActive] = useState(-1);
  const boxRef = useRef<HTMLDivElement>(null);

  useEffect(() => setQ(defaultValue), [defaultValue]);

  useEffect(() => {
    const term = q.trim();
    if (term.length < 2) {
      setData(null);
      return;
    }
    const ctrl = new AbortController();
    const t = setTimeout(async () => {
      setLoading(true);
      try {
        const res = await fetch(`/api/search/suggest?q=${encodeURIComponent(term)}`, { signal: ctrl.signal });
        if (res.ok) setData(await res.json());
      } catch {
        /* abortado ou offline: mantém sugestões anteriores */
      } finally {
        setLoading(false);
      }
    }, 180);
    return () => {
      clearTimeout(t);
      ctrl.abort();
    };
  }, [q]);

  useEffect(() => {
    const close = (e: MouseEvent) => {
      if (!boxRef.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, []);

  const term = q.trim();
  const items: Item[] = [];
  if (term.length >= 2) {
    items.push({ key: "s", href: `/busca?q=${encodeURIComponent(term)}`, label: `Buscar “${term}” em todas as ofertas`, kind: "search" });
    data?.deals.forEach((d) => items.push({ key: `d${d.slug}`, href: `/ofertas/${d.slug}`, label: d.title, kind: "deal", price: d.price, imageUrl: d.imageUrl }));
    data?.categories.forEach((c) => items.push({ key: `c${c.slug}`, href: `/categorias/${c.slug}`, label: c.name, kind: "category" }));
    data?.tags.forEach((t) => items.push({ key: `t${t.slug}`, href: `/busca?tag=${t.slug}`, label: t.name, kind: "tag" }));
  }
  const showList = open && items.length > 0;

  const go = (href: string) => {
    setOpen(false);
    onNavigate?.();
    router.push(href);
  };

  return (
    <div ref={boxRef} className="relative w-full">
      <form
        action="/busca"
        method="get"
        role="search"
        onSubmit={(e) => {
          e.preventDefault();
          const picked = active >= 0 ? items[active] : undefined;
          if (picked) go(picked.href);
          else if (term) go(`/busca?q=${encodeURIComponent(term)}`);
        }}
      >
        <label htmlFor={`${listId}-input`} className="sr-only">
          Buscar ofertas
        </label>
        <Search className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-muted" aria-hidden />
        <input
          id={`${listId}-input`}
          name="q"
          type="search"
          value={q}
          autoFocus={autoFocus}
          autoComplete="off"
          maxLength={100}
          role="combobox"
          aria-expanded={showList}
          aria-controls={`${listId}-list`}
          aria-activedescendant={active >= 0 ? `${listId}-${active}` : undefined}
          onChange={(e) => {
            setQ(e.target.value);
            setOpen(true);
            setActive(-1);
          }}
          onFocus={() => setOpen(true)}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown") {
              e.preventDefault();
              setOpen(true);
              setActive((a) => Math.min(items.length - 1, a + 1));
            } else if (e.key === "ArrowUp") {
              e.preventDefault();
              setActive((a) => Math.max(-1, a - 1));
            } else if (e.key === "Escape") {
              setOpen(false);
              setActive(-1);
            }
          }}
          placeholder="Buscar produto, marca, loja ou categoria"
          className="h-11 w-full rounded-full border border-white/10 bg-white ring-1 ring-black/5 pl-10 pr-10 text-sm text-ink shadow-[0_8px_24px_-16px_rgb(0_0_0/0.6)] outline-none transition-[box-shadow,border-color] placeholder:text-muted focus:border-brand-400 focus:ring-4 focus:ring-brand-400/30 [&::-webkit-search-cancel-button]:hidden"
        />
        {loading ? (
          <Loader2 className="absolute right-3.5 top-1/2 size-4 -translate-y-1/2 animate-spin text-muted" aria-hidden />
        ) : q ? (
          <button type="button" onClick={() => { setQ(""); setData(null); }} className="absolute right-2 top-1/2 grid size-7 -translate-y-1/2 place-items-center rounded-full text-muted hover:bg-slate-100" aria-label="Limpar busca">
            <X className="size-4" aria-hidden />
          </button>
        ) : null}
      </form>

      {showList && (
        <ul id={`${listId}-list`} role="listbox" className="absolute inset-x-0 top-full z-50 mt-1.5 max-h-[70vh] overflow-auto rounded-xl border border-line bg-white py-1.5 shadow-lift">
          {items.map((it, i) => (
            <li key={it.key} id={`${listId}-${i}`} role="option" aria-selected={i === active}>
              <a
                href={it.href}
                onMouseEnter={() => setActive(i)}
                onClick={(e) => {
                  e.preventDefault();
                  go(it.href);
                }}
                className={`flex items-center gap-3 px-3 py-2 text-sm ${i === active ? "bg-brand-50" : ""}`}
              >
                {it.kind === "deal" ? (
                  <span className="grid size-9 shrink-0 place-items-center overflow-hidden rounded-md border border-line-soft bg-white">
                    {it.imageUrl ? (
                      <img src={it.imageUrl} alt="" className="max-h-full max-w-full object-contain" loading="lazy" />
                    ) : null}
                  </span>
                ) : (
                  <span className="grid size-9 shrink-0 place-items-center rounded-md bg-slate-100 text-ink-soft">
                    {it.kind === "category" ? <LayoutGrid className="size-4" aria-hidden /> : it.kind === "tag" ? <Tag className="size-4" aria-hidden /> : <Search className="size-4" aria-hidden />}
                  </span>
                )}
                <span className="min-w-0 flex-1">
                  <span className="line-clamp-1 text-ink">{it.label}</span>
                  <span className="text-xs text-muted">{it.kind === "deal" ? "Oferta" : it.kind === "category" ? "Categoria" : it.kind === "tag" ? "Tag" : "Busca"}</span>
                </span>
                {it.price && <span className="tabular shrink-0 font-bold text-ink">{formatPrice(it.price)}</span>}
              </a>
            </li>
          ))}
          {data && data.deals.length === 0 && data.categories.length === 0 && data.tags.length === 0 && (
            <li className="px-3 py-2 text-xs text-muted">Nenhuma sugestão direta. Enter busca em todas as ofertas.</li>
          )}
        </ul>
      )}
    </div>
  );
}
