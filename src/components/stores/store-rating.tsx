"use client";

import { useState } from "react";
import { Star } from "lucide-react";
import { cn } from "@/lib/utils/format";

type Summary = { average: number | null; count: number; mine: number | null };

/** Estrelas da loja: média real das avaliações e um clique para o visitante dar a sua nota. */
export function StoreRating({ slug, storeName, initial }: { slug: string; storeName: string; initial: Summary }) {
  const [data, setData] = useState(initial);
  const [hover, setHover] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  const rate = async (stars: number) => {
    setBusy(true);
    setMsg(null);
    try {
      const res = await fetch(`/api/stores/${slug}/rating`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ stars }) });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? "Não foi possível salvar.");
      setData(json);
      setMsg("Obrigado pela avaliação!");
    } catch (e) {
      setMsg((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const shown = hover ?? data.mine ?? (data.average ? Math.round(data.average) : 0);
  return (
    <div>
      <div className="flex items-center gap-2">
        <div className="flex" onMouseLeave={() => setHover(null)} role="radiogroup" aria-label={`Avaliar ${storeName}`}>
          {[1, 2, 3, 4, 5].map((n) => (
            <button
              key={n}
              type="button"
              disabled={busy}
              role="radio"
              aria-checked={data.mine === n}
              aria-label={`${n} ${n === 1 ? "estrela" : "estrelas"}`}
              onMouseEnter={() => setHover(n)}
              onClick={() => rate(n)}
              className="p-0.5 disabled:cursor-wait"
            >
              <Star className={cn("size-6 transition-colors", n <= shown ? "fill-[#FACC16] text-[#FACC16]" : "text-slate-300")} aria-hidden />
            </button>
          ))}
        </div>
        {data.average !== null && (
          <span className="tabular font-display text-lg font-extrabold text-ink">
            {data.average.toFixed(1).replace(".", ",")}
            <span className="text-sm font-semibold text-muted">/5</span>
          </span>
        )}
      </div>
      <p className="mt-1 text-sm text-muted">
        {data.count === 0 ? "Seja o primeiro a avaliar esta loja." : `${data.count} ${data.count === 1 ? "avaliação" : "avaliações"}`}
        {data.mine && data.count > 0 && ` · sua nota: ${data.mine}`}
      </p>
      {msg && <p className="mt-1 text-xs font-semibold text-brand-700">{msg}</p>}
    </div>
  );
}
