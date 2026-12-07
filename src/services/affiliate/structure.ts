import type { Platform } from "@prisma/client";

/**
 * Link de afiliado: o administrador decide. Aceitamos qualquer link http(s) sem analisar
 * domínio, formato ou parâmetros. Só recusamos o que nem é um link (ou traz usuário/senha
 * embutidos), porque o site redireciona o visitante para ele.
 */
export function acceptAffiliateUrl(raw: string): { valid: boolean; normalizedUrl: string | null; reason?: string; warning?: string } {
  let u: URL;
  try {
    u = new URL(raw.trim());
  } catch {
    return { valid: false, normalizedUrl: null, reason: "Cole um link completo, começando com https://" };
  }
  if (u.protocol !== "https:" && u.protocol !== "http:") return { valid: false, normalizedUrl: null, reason: "Cole um link completo, começando com https://" };
  if (u.username || u.password) return { valid: false, normalizedUrl: null, reason: "Link com usuário/senha embutidos não é permitido." };
  return { valid: true, normalizedUrl: u.toString() };
}

export function validateAffiliateStructure(_platform: Platform, raw: string): { valid: boolean; reason?: string; warning?: string } {
  const r = acceptAffiliateUrl(raw);
  return { valid: r.valid, reason: r.reason };
}
