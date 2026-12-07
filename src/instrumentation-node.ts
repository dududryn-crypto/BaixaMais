import { appendFile, mkdir, rename, stat } from "node:fs/promises";
import { join } from "node:path";

/**
 * Verificações de inicialização (somente runtime Node.js).
 * Importado por src/instrumentation.ts no padrão recomendado pelo Next.
 */
export async function registerNode() {
  // Durante o `next build` não validamos .env nem conectamos em serviços
  if (process.env.NEXT_PHASE === "phase-production-build") return;
  const { env } = await import("@/lib/env");
  try {
    env();
  } catch (e) {
    const bar = "=".repeat(72);
    console.error(`\n${bar}\n${(e as Error).message}\n${bar}\n`);
    // Mensagem limpa no lugar de um stack trace longo
    process.exit(1);
  }

  const { checkDatabase } = await import("@/lib/db/health");
  const { redisIsUp } = await import("@/lib/queue/redis");
  const [db, redis] = await Promise.all([checkDatabase(), redisIsUp(1500)]);
  if (db.ok) console.log("[baixamais] PostgreSQL: conectado.");
  else console.warn(`[baixamais] PostgreSQL INDISPONÍVEL: ${db.reason}\n          ${db.hint}`);
  if (redis) console.log("[baixamais] Redis: conectado.");
  else
    console.warn(
      "[baixamais] Redis indisponível (opcional para o site): rate limit usa memória; no modo local, o monitor cuida do WhatsApp e das ofertas agendadas.",
    );
}

/** Grava o erro em logs/erros-servidor.log (chamado por onRequestError em src/instrumentation.ts). */
export async function logRequestError(err: unknown, request: { path: string; method: string }, context: { routePath?: string; routeType?: string }) {
  try {
    const dir = join(process.cwd(), "logs");
    const file = join(dir, "erros-servidor.log");
    await mkdir(dir, { recursive: true });
    const size = await stat(file).then((s) => s.size).catch(() => 0);
    if (size > 2_000_000) await rename(file, join(dir, "erros-servidor.old.log")).catch(() => undefined);
    const e = err as { message?: string; stack?: string; digest?: string };
    const path = request.path.split("?")[0];
    const line = [
      `[${new Date().toISOString()}] ${request.method} ${path} (${context.routeType ?? "?"} ${context.routePath ?? ""}) digest=${e.digest ?? "-"}`,
      (e.stack ?? e.message ?? String(err)).split("\n").slice(0, 12).join("\n"),
      "",
    ].join("\n");
    await appendFile(file, line + "\n", "utf8");
  } catch {
    /* nunca atrapalhar a resposta */
  }
}
