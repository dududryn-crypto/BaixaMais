"use client";

import { useActionState, useState } from "react";
import { Check, Copy, Loader2, Sparkles } from "lucide-react";
import { askCentralAction, type AskState } from "@/app/admin/(panel)/actions";

export function CopyButton({ text, label = "Copiar link" }: { text: string; label?: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
          setDone(true);
          setTimeout(() => setDone(false), 1500);
        } catch {
          /* navegador sem permissão de área de transferência */
        }
      }}
      className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-line bg-white px-2.5 text-xs font-semibold text-ink-soft hover:border-brand-200 hover:text-brand-700"
    >
      {done ? <Check className="size-3.5 text-good" aria-hidden /> : <Copy className="size-3.5" aria-hidden />}
      {done ? "Copiado" : label}
    </button>
  );
}

const EXAMPLES = [
  "Quais ofertas pendentes da Amazon recebemos hoje?",
  "Quais grupos enviam mais ofertas aproveitáveis?",
  "Quais lojas aparecem mais?",
  "Liste os produtos com maior potencial de publicação.",
  "Quais produtos já foram capturados em mais de um grupo?",
  "Quais ofertas têm cupons?",
];

export function AskCentral() {
  const [state, action, pending] = useActionState<AskState, FormData>(askCentralAction, undefined);
  const [q, setQ] = useState("");
  return (
    <div>
      <form action={action} className="flex flex-col gap-2 sm:flex-row">
        <label htmlFor="central-q" className="sr-only">Pergunta</label>
        <input id="central-q" name="question" value={q} onChange={(e) => setQ(e.target.value)} maxLength={400} placeholder="Pergunte sobre a Central, ex.: quais ofertas com cupom chegaram hoje?" className="field flex-1" />
        <button type="submit" disabled={pending || q.trim().length < 3} className="inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-brand-500 px-4 text-sm font-semibold text-white hover:bg-brand-600 disabled:opacity-50">
          {pending ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Sparkles className="size-4" aria-hidden />} Perguntar
        </button>
      </form>
      <div className="mt-2 flex flex-wrap gap-1.5">
        {EXAMPLES.map((e) => (
          <button key={e} type="button" onClick={() => setQ(e)} className="rounded-full bg-brand-50 px-2.5 py-1 text-xs text-brand-800 hover:bg-brand-100">
            {e}
          </button>
        ))}
      </div>
      {state && (
        <div className="mt-4 space-y-3" aria-live="polite">
          <p className={`rounded-lg px-4 py-3 text-sm ${state.ok ? "bg-brand-50 text-brand-900" : "bg-warn-soft text-warn"}`}>{state.answer}</p>
          {state.table && state.table.rows.length > 0 && (
            <div className="overflow-x-auto rounded-xl border border-line">
              <table className="w-full text-left text-sm">
                <thead className="bg-paper text-xs text-muted">
                  <tr>{state.table.columns.map((c) => <th key={c} className="px-3 py-2 font-semibold">{c}</th>)}</tr>
                </thead>
                <tbody className="divide-y divide-line-soft">
                  {state.table.rows.map((r, i) => (
                    <tr key={i}>{r.map((v, j) => <td key={j} className="px-3 py-2">{v}</td>)}</tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <p className="text-xs text-muted">A IA só monta a consulta; os números vêm direto do banco. Nada é alterado por aqui.</p>
        </div>
      )}
    </div>
  );
}
