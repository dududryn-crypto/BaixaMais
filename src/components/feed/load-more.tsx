"use client";

import { useState } from "react";
import { Loader2 } from "lucide-react";
import type { FeedDeal, FeedPage } from "@/lib/feed/types";
import { OfferCard, OfferCardSkeleton } from "./offer-card";

/**
 * "Carregar mais": busca a próxima página em /api/feed com os mesmos filtros e
 * acrescenta os cards. Sem JS, o link leva à próxima página normalmente.
 */
export function LoadMore({ query, nextPage, nextHref, remaining }: { query: string; nextPage: number; nextHref: string; remaining: number }) {
  const [items, setItems] = useState<FeedDeal[]>([]);
  const [page, setPage] = useState(nextPage);
  const [left, setLeft] = useState(remaining);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams(query);
      qs.set("pagina", String(page));
      const res = await fetch(`/api/feed?${qs}`);
      if (!res.ok) throw new Error();
      const data: FeedPage = await res.json();
      setItems((prev) => {
        const seen = new Set(prev.map((p) => p.id));
        return [...prev, ...data.items.filter((d) => !seen.has(d.id))];
      });
      setPage(data.page + 1);
      setLeft(data.hasMore ? Math.max(0, data.total - data.page * data.pageSize) : 0);
    } catch {
      setError("Não foi possível carregar mais ofertas. Tente de novo.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <>
      {items.map((d) => (
        <OfferCard key={d.id} deal={d} />
      ))}
      {loading && Array.from({ length: 4 }, (_, i) => <OfferCardSkeleton key={`s${i}`} />)}
      {left > 0 && (
        <div className="col-span-full mt-2 flex flex-col items-center gap-2">
          <a
            href={nextHref.replace(/pagina=\d+/, `pagina=${page}`)}
            onClick={(e) => {
              e.preventDefault();
              if (!loading) void load();
            }}
            aria-disabled={loading}
            className="inline-flex h-11 items-center gap-2 rounded-full border border-line bg-white px-6 text-sm font-semibold text-ink hover:border-brand-400 hover:text-brand-700"
          >
            {loading && <Loader2 className="size-4 animate-spin" aria-hidden />}
            Carregar mais ofertas <span className="tabular text-muted">({left})</span>
          </a>
          {error && <p role="status" className="text-sm text-bad">{error}</p>}
        </div>
      )}
    </>
  );
}
