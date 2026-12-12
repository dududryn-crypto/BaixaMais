"use client";

import { useState } from "react";
import { Check, Copy, Share2, Ticket } from "lucide-react";

/** Caixa do cupom com botão de copiar. */
export function CouponBox({ code, description }: { code: string; description?: string | null }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      /* sem permissão: o código continua visível para copiar manualmente */
    }
  };
  return (
    <div className="rounded-lg border border-dashed border-accent-600/60 bg-accent-100/60 p-3">
      <p className="flex items-center gap-1.5 text-xs font-bold text-[#854d0e]">
        <Ticket className="size-3.5" aria-hidden /> Cupom
      </p>
      <div className="mt-1.5 flex items-center gap-2">
        <code className="min-w-0 flex-1 truncate rounded-md bg-white px-3 py-2 font-mono text-sm font-bold tracking-wide text-ink">{code}</code>
        <button type="button" onClick={copy} className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full bg-ink px-3.5 text-sm font-semibold text-white hover:bg-ink-soft">
          {copied ? <Check className="size-4" aria-hidden /> : <Copy className="size-4" aria-hidden />}
          {copied ? "Copiado" : "Copiar"}
        </button>
      </div>
      {description && <p className="mt-1.5 text-xs text-ink-soft">{description}</p>}
    </div>
  );
}

/** Compartilhar: menu nativo do sistema quando existe; senão copia o link. */
export function ShareButton({ title }: { title: string }) {
  const [done, setDone] = useState(false);
  const share = async () => {
    const url = `${window.location.origin}${window.location.pathname}${window.location.search}`;
    try {
      if (navigator.share) await navigator.share({ title, url });
      else {
        await navigator.clipboard.writeText(url);
        setDone(true);
        setTimeout(() => setDone(false), 2000);
      }
    } catch {
      /* cancelado pelo usuário */
    }
  };
  return (
    <button type="button" onClick={share} className="inline-flex h-9 items-center gap-1.5 rounded-full px-3 text-sm font-semibold text-ink-soft hover:bg-slate-100">
      {done ? <Check className="size-4" aria-hidden /> : <Share2 className="size-4" aria-hidden />}
      {done ? "Link copiado" : "Compartilhar"}
    </button>
  );
}

/** Cupom compacto ao lado do botão da loja: código + copiar. */
export function CouponChip({ code }: { code: string }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      /* o código continua visível */
    }
  };
  return (
    <button
      type="button"
      onClick={copy}
      title="Copiar cupom"
      className="inline-flex h-11 min-w-0 items-center justify-center gap-2 rounded-xl border-2 border-dashed border-line px-3 font-mono text-sm font-bold tracking-wide text-ink hover:border-brand-400"
    >
      <span className="truncate">{code}</span>
      {copied ? <Check className="size-4 shrink-0 text-good" aria-hidden /> : <Copy className="size-4 shrink-0 text-brand-600" aria-hidden />}
      <span className="sr-only">{copied ? "Cupom copiado" : "Copiar cupom"}</span>
    </button>
  );
}

/** Compartilhar no WhatsApp (abre o app ou o WhatsApp Web com o link da oferta). */
export function WhatsAppShare({ title }: { title: string }) {
  const open = () => {
    const url = `${window.location.origin}${window.location.pathname}`;
    window.open(`https://wa.me/?text=${encodeURIComponent(`${title} ${url}`)}`, "_blank", "noopener");
  };
  return (
    <button type="button" onClick={open} className="inline-flex h-10 shrink-0 items-center gap-2 rounded-full border border-line bg-white px-4 text-sm font-bold text-ink hover:border-[#25D366]">
      <svg viewBox="0 0 24 24" className="size-4 fill-[#25D366]" aria-hidden>
        <path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2Zm0 18.2a8.2 8.2 0 0 1-4.2-1.2l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2Zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8-.2-.1-.4-.1-.6.1l-.8 1c-.1.2-.3.2-.5.1a6.7 6.7 0 0 1-3.3-2.9c-.2-.4.2-.4.7-1.3.1-.2 0-.3 0-.4l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5a1 1 0 0 0-.7.3 3 3 0 0 0-.9 2.2 5.2 5.2 0 0 0 1.1 2.8 11.9 11.9 0 0 0 4.6 4c1.7.7 2.3.8 3.2.7.5-.1 1.5-.6 1.8-1.2.2-.6.2-1.1.1-1.2l-.4-.2Z" />
      </svg>
      Compartilhar
    </button>
  );
}
