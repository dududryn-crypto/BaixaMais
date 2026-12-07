"use client";

import { useEffect, type ReactNode } from "react";
import { ExternalLink } from "lucide-react";
import { buttonClass } from "@/components/ui/primitives";

function sourceParam(): string | undefined {
  try {
    const p = new URLSearchParams(window.location.search);
    const s = p.get("utm_source") || p.get("src");
    return s && /^[a-z0-9_-]{1,40}$/i.test(s) ? s.toLowerCase() : undefined;
  } catch {
    return undefined;
  }
}

function send(path: string, body: Record<string, unknown>) {
  const payload = JSON.stringify(body);
  // sendBeacon não bloqueia a navegação; fetch keepalive é o fallback
  if (navigator.sendBeacon) {
    const ok = navigator.sendBeacon(path, new Blob([payload], { type: "application/json" }));
    if (ok) return;
  }
  void fetch(path, { method: "POST", body: payload, headers: { "Content-Type": "application/json" }, keepalive: true }).catch(() => undefined);
}

/** Registra uma visualização da página da oferta (uma vez por carregamento). */
export function ViewTracker({ dealId }: { dealId: string }) {
  useEffect(() => {
    send("/api/track/view", { dealId, source: sourceParam() });
  }, [dealId]);
  return null;
}

/**
 * Botão de compra: o href é o LINK AFILIADO DIRETO (sem redirecionamento intermediário),
 * preservando as regras de atribuição da loja. O clique é registrado em paralelo.
 */
export function BuyButton({
  dealId,
  href,
  children,
  size = "lg",
  className,
  source,
}: {
  dealId: string;
  href: string;
  children: ReactNode;
  size?: "sm" | "md" | "lg";
  className?: string;
  source?: string;
}) {
  return (
    <a
      href={href}
      target="_blank"
      rel="sponsored noopener"
      className={buttonClass("primary", size, className)}
      onClick={() => send("/api/track/click", { dealId, source: source ?? sourceParam() })}
    >
      {children}
      <ExternalLink className="size-4" aria-hidden />
    </a>
  );
}
