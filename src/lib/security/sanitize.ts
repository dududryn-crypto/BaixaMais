/**
 * Sanitização de conteúdo textual vindo de admins, APIs externas ou IA.
 * O site renderiza tudo como texto via React (que já escapa HTML); estas funções
 * removem marcação e caracteres de controle antes de persistir, como defesa em profundidade.
 * Nunca usamos dangerouslySetInnerHTML com conteúdo dinâmico.
 */

const CONTROL_CHARS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;

export function stripTags(input: string): string {
  return input
    .replace(/<script[\s\S]*?<\/script>/gi, "")
    .replace(/<style[\s\S]*?<\/style>/gi, "")
    .replace(/<[^>]*>/g, "");
}

export function sanitizeText(input: string | null | undefined, maxLength = 10_000): string {
  if (!input) return "";
  return stripTags(input).replace(CONTROL_CHARS, "").replace(/[ \t]+/g, " ").trim().slice(0, maxLength);
}

export function sanitizeMultiline(input: string | null | undefined, maxLength = 20_000): string {
  if (!input) return "";
  return stripTags(input)
    .replace(CONTROL_CHARS, "")
    .replace(/\r\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim()
    .slice(0, maxLength);
}

/** Aceita apenas URLs http(s) absolutas. Bloqueia javascript:, data:, etc. */
export function safeHttpUrl(input: string | null | undefined): string | null {
  if (!input) return null;
  try {
    const url = new URL(input.trim());
    if (url.protocol !== "https:" && url.protocol !== "http:") return null;
    if (url.username || url.password) return null;
    return url.toString();
  } catch {
    return null;
  }
}

/** Referrer reduzido à origem (sem caminho/query), para não guardar dados pessoais. */
export function referrerOrigin(input: string | null | undefined): string | null {
  const url = safeHttpUrl(input);
  if (!url) return null;
  return new URL(url).hostname.slice(0, 200);
}
