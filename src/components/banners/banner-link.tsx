"use client";

import type { ReactNode } from "react";

function track(bannerId: string) {
  const payload = JSON.stringify({ bannerId });
  if (navigator.sendBeacon?.("/api/track/banner", new Blob([payload], { type: "application/json" }))) return;
  void fetch("/api/track/banner", { method: "POST", body: payload, headers: { "Content-Type": "application/json" }, keepalive: true }).catch(() => undefined);
}

/** Link de banner: registra o clique; externos abrem em nova aba como patrocinados. */
export function BannerLink({ id, href, external, sponsored, className, children, label }: { id: string; href: string; external: boolean; sponsored: boolean; className?: string; children: ReactNode; label: string }) {
  return (
    <a
      href={href}
      aria-label={label}
      className={className}
      onClick={() => track(id)}
      {...(external ? { target: "_blank", rel: sponsored ? "sponsored noopener" : "noopener" } : {})}
    >
      {children}
    </a>
  );
}
