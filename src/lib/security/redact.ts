/**
 * Remove segredos de textos/objetos antes de logar ou persistir.
 * Cobre chaves de API (OpenAI, Anthropic), tokens Bearer, tokens OAuth do ML,
 * senhas em URLs de conexão e campos com nomes sensíveis.
 */
const PATTERNS: Array<[RegExp, string]> = [
  [/sk-(?:proj-|ant-)?[A-Za-z0-9_-]{8,}/g, "sk-***"],
  [/Bearer\s+[A-Za-z0-9._~+/=-]{8,}/gi, "Bearer ***"],
  [/APP_USR-[A-Za-z0-9-]{8,}/g, "APP_USR-***"],
  [/TG-[A-Za-z0-9-]{8,}/g, "TG-***"],
  [/(postgres(?:ql)?|redis|rediss):\/\/([^:@\s/]+):[^@\s]+@/gi, "$1://$2:***@"],
  [/([?&](?:access_token|token|key|api_key|client_secret|code|password)=)[^&\s]+/gi, "$1***"],
];
const SENSITIVE_KEY = /(pass(word)?|secret|token|api[_-]?key|authorization|cookie|credential)/i;

export function redactText(input: string): string {
  let s = input;
  for (const [re, rep] of PATTERNS) s = s.replace(re, rep);
  return s;
}

export function redactValue(value: unknown, depth = 0): unknown {
  if (depth > 6) return "[profundidade máxima]";
  if (typeof value === "string") return redactText(value).slice(0, 4000);
  if (Array.isArray(value)) return value.slice(0, 50).map((v) => redactValue(v, depth + 1));
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>).slice(0, 60)) {
      out[k] = SENSITIVE_KEY.test(k) ? "***" : redactValue(v, depth + 1);
    }
    return out;
  }
  return value;
}
