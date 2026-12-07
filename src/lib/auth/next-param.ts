/** Só aceita voltar para caminhos internos do site público (evita redirecionamento aberto). */
export function safeNextParam(v: unknown, fallback = "/conta"): string {
  const s = typeof v === "string" ? v : "";
  return /^\/(?!\/)[A-Za-z0-9\-_/?=&%.]*$/.test(s) && !s.startsWith("/admin") && !s.startsWith("/api") ? s : fallback;
}
