"use client";

import { useState, useTransition } from "react";
import { ThumbsDown, ThumbsUp } from "lucide-react";
import { cn } from "@/lib/utils/format";

/** Gostei / não gostei (uma reação por visitante, alternável). Atualização otimista. */
export function ReactionButtons({
  dealId,
  likes,
  dislikes,
  mine = 0,
  size = "sm",
}: {
  dealId: string;
  likes: number;
  dislikes: number;
  mine?: -1 | 0 | 1;
  size?: "sm" | "md";
}) {
  const [state, setState] = useState({ likes, dislikes, mine });
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const vote = (value: 1 | -1) => {
    const prev = state;
    // otimista
    const next = { ...prev };
    if (prev.mine === value) {
      next.mine = 0;
      if (value === 1) next.likes--;
      else next.dislikes--;
    } else {
      if (prev.mine === 1) next.likes--;
      if (prev.mine === -1) next.dislikes--;
      next.mine = value;
      if (value === 1) next.likes++;
      else next.dislikes++;
    }
    setState(next);
    setError(null);
    start(async () => {
      try {
        const res = await fetch(`/api/deals/${dealId}/reaction`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ value }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error ?? "Não foi possível registrar.");
        setState({ likes: data.likes, dislikes: data.dislikes, mine: data.mine });
      } catch (e) {
        setState(prev);
        setError((e as Error).message);
      }
    });
  };

  const btn = size === "md" ? "h-9 px-3 text-sm" : "h-7 px-2 text-xs";
  const icon = size === "md" ? "size-4" : "size-3.5";
  return (
    <div className="relative z-10 inline-flex items-center gap-1" aria-busy={pending}>
      <button
        type="button"
        onClick={() => vote(1)}
        aria-pressed={state.mine === 1}
        aria-label={`Gostei (${state.likes})`}
        className={cn("tabular inline-flex items-center gap-1 rounded-full font-semibold transition-colors", btn, state.mine === 1 ? "bg-brand-100 text-brand-700" : "text-ink-soft hover:bg-slate-100")}
      >
        <ThumbsUp className={icon} aria-hidden /> {Math.max(0, state.likes)}
      </button>
      <button
        type="button"
        onClick={() => vote(-1)}
        aria-pressed={state.mine === -1}
        aria-label={`Não gostei (${state.dislikes})`}
        className={cn("inline-flex items-center rounded-full transition-colors", btn, state.mine === -1 ? "bg-slate-200 text-ink" : "text-muted hover:bg-slate-100")}
      >
        <ThumbsDown className={icon} aria-hidden />
      </button>
      {error && (
        <span role="status" className="absolute left-0 top-full mt-1 whitespace-nowrap rounded bg-ink px-2 py-1 text-[0.7rem] text-white">
          {error}
        </span>
      )}
    </div>
  );
}
