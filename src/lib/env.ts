import { z } from "zod";

/**
 * Validação centralizada das variáveis de ambiente do servidor.
 * Falha cedo e com mensagem clara se algo obrigatório estiver ausente.
 * Nunca importe este módulo em Client Components.
 */
const schema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  APP_URL: z.string().url().default("http://localhost:3210"),
  DATABASE_URL: z
    .string({ error: "DATABASE_URL não definida" })
    .regex(/^postgres(ql)?:\/\//, "DATABASE_URL deve começar com postgresql://"),
  REDIS_URL: z.string().default("redis://127.0.0.1:6379/7"),
  REDIS_PREFIX: z.string().regex(/^[a-z0-9_-]+$/i).default("faisca"),
  AUTH_SECRET: z
    .string({ error: "AUTH_SECRET não definida" })
    .min(32, "AUTH_SECRET deve ter ao menos 32 caracteres"),
  AI_PROVIDER: z.string().default("openai"),
  OPENAI_API_KEY: z.string().optional(),
  OPENAI_MODEL: z.string().optional(),
  STORAGE_DIR: z.string().optional(),
  ANTHROPIC_API_KEY: z.string().optional(),
  AI_MODEL: z.string().optional(),
  WORKER_CONCURRENCY: z.coerce.number().int().min(1).max(20).default(2),
  /** WhatsApp (Evolution API): token secreto exigido no webhook (mín. 24 caracteres) */
  EVOLUTION_WEBHOOK_TOKEN: z.string().min(24, "EVOLUTION_WEBHOOK_TOKEN deve ter ao menos 24 caracteres").optional(),
  /** Opcional, só para responder no WhatsApp */
  EVOLUTION_API_URL: z.string().url().optional(),
  EVOLUTION_API_KEY: z.string().optional(),
  // Nome, id ou token da instância (o nome certo é descoberto na Evolution). Pode ter espaços.
  EVOLUTION_INSTANCE: z.string().trim().min(1).max(200).optional(),
});

export type Env = z.infer<typeof schema>;

let cached: Env | null = null;

/** Mensagem legível, com o que fazer, para cada problema de configuração. */
export function formatEnvError(issues: ReadonlyArray<{ path: ReadonlyArray<PropertyKey>; message: string }>): string {
  const lines = issues.map((i) => `  - ${i.path.map(String).join(".")}: ${i.message}`);
  return [
    "Configuração inválida no arquivo .env:",
    ...lines,
    "",
    "Como resolver:",
    "  1. Na raiz do projeto, rode:  npm run setup:env",
    "     (preenche AUTH_SECRET vazio com um valor aleatório e faz backup do .env; não altera valores já preenchidos)",
    "  2. Ou gere a chave manualmente e cole em AUTH_SECRET no .env:",
    "     node -e \"console.log(require('crypto').randomBytes(32).toString('hex'))\"",
    "  3. Reinicie o servidor.",
  ].join("\n");
}

let warned = false;

export function env(): Env {
  if (cached) return cached;
  // Valores vazios no .env (ex.: "AUTH_SECRET=") contam como ausentes
  const source = Object.fromEntries(Object.entries(process.env).filter(([, v]) => v !== ""));
  let parsed = schema.safeParse(source);
  if (!parsed.success) {
    // Variável opcional com valor inválido (ex.: integração mal preenchida) não derruba o site:
    // ela é ignorada com um aviso. Só as obrigatórias (AUTH_SECRET, DATABASE_URL...) impedem a subida.
    const bad = [...new Set(parsed.error.issues.map((i) => String(i.path[0] ?? "")))];
    const softened = { ...source } as Record<string, string | undefined>;
    for (const k of bad) delete softened[k];
    const retry = schema.safeParse(softened);
    if (retry.success) {
      if (!warned) {
        warned = true;
        console.warn(`[config] Ignorando no .env (valor inválido): ${parsed.error.issues.map((i) => `${String(i.path[0])} (${i.message})`).join("; ")}. Corrija e reinicie para usar.`);
      }
      parsed = retry;
    } else {
      const err = new Error(formatEnvError(parsed.error.issues));
      err.name = "ConfigError";
      throw err;
    }
  }
  cached = parsed.data;
  return cached;
}

export const isProd = () => process.env.NODE_ENV === "production";
