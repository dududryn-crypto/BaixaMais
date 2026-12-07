import { prisma } from "./prisma";

export type DbHealth = { ok: true } | { ok: false; reason: string; hint: string };

let cache: { at: number; value: DbHealth } | null = null;

function describe(e: unknown): { reason: string; hint: string } {
  const err = e as { code?: string; message?: string; errorCode?: string };
  const code = err.errorCode ?? err.code ?? "";
  const msg = err.message ?? String(e);
  let host = "";
  try {
    const u = new URL(process.env.DATABASE_URL ?? "");
    host = `${u.hostname}:${u.port || "5432"}${u.pathname}`;
  } catch {
    /* ignore */
  }
  if (code === "P1001" || /Can't reach database server|ECONNREFUSED/i.test(msg))
    return {
      reason: `não foi possível conectar em ${host || "DATABASE_URL"}.`,
      hint: "Inicie o PostgreSQL (ex.: docker compose -f docker-compose.dev.yml up -d) e confira DATABASE_URL no .env.",
    };
  if (code === "P1000" || /authentication failed/i.test(msg))
    return { reason: "usuário ou senha do banco recusados.", hint: "Confira usuário e senha em DATABASE_URL no .env." };
  if (code === "P1003" || /does not exist/i.test(msg))
    return { reason: `o banco ${host} não existe.`, hint: "Crie o banco ou rode: npx prisma migrate deploy" };
  if (/relation .* does not exist|P2021/i.test(msg) || code === "P2021")
    return { reason: "as tabelas ainda não foram criadas.", hint: "Rode: npx prisma migrate deploy" };
  if (/DATABASE_URL/i.test(msg)) return { reason: "DATABASE_URL ausente ou inválida.", hint: "Defina DATABASE_URL no .env." };
  return { reason: msg.split("\n").find((l) => l.trim()) ?? "erro desconhecido", hint: "Veja o log do servidor." };
}

/** Verifica conexão e existência das tabelas. Resultado em cache por 10 s. */
export async function checkDatabase(timeoutMs = 3000): Promise<DbHealth> {
  if (cache && Date.now() - cache.at < 10_000) return cache.value;
  let value: DbHealth;
  try {
    await Promise.race([
      prisma.$queryRaw`SELECT 1 FROM "Setting" LIMIT 1`,
      new Promise((_, rej) => setTimeout(() => rej(new Error("Can't reach database server (timeout)")), timeoutMs)),
    ]);
    value = { ok: true };
  } catch (e) {
    value = { ok: false, ...describe(e) };
  }
  cache = { at: Date.now(), value };
  return value;
}
