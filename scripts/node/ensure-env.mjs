// Garante o mínimo para o site subir, SEM reescrever o .env:
// - se AUTH_SECRET ou DATABASE_URL estiverem vazios em .env/.env.local, grava o valor que falta
//   no .env.local (arquivo local, ignorado pelo git, que o Next lê com prioridade sobre o .env);
// - exporta as variáveis do projeto para process.env, para que banco, migrações, site e monitor
//   recebam exatamente os mesmos valores.
import { randomBytes } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { ROOT, readDotEnv } from "./env.mjs";

const DEV_DB = "postgresql://faisca:faisca-dev@127.0.0.1:55432/faisca_ofertas?schema=public";

export function setInLocal(values) {
  const file = join(ROOT, ".env.local");
  const text = existsSync(file) ? readFileSync(file, "utf8") : "# Valores locais gerados automaticamente (têm prioridade sobre o .env)\n";
  const eol = text.includes("\r\n") ? "\r\n" : "\n";
  const lines = text.split(/\r?\n/);
  for (const [k, v] of Object.entries(values)) {
    const re = new RegExp(`^\\s*${k}\\s*=`);
    const i = lines.findIndex((l) => re.test(l));
    if (i >= 0) lines[i] = `${k}=${v}`;
    else lines.splice(lines.length && lines.at(-1) === "" ? lines.length - 1 : lines.length, 0, `${k}=${v}`);
  }
  writeFileSync(file, lines.join(eol).replace(/(\r?\n)*$/, eol));
}

export function ensureEnv() {
  const env = readDotEnv();
  const fill = {};
  if (!env.AUTH_SECRET || env.AUTH_SECRET.length < 32) fill.AUTH_SECRET = randomBytes(32).toString("hex");
  if (!env.DATABASE_URL) fill.DATABASE_URL = DEV_DB;
  if (Object.keys(fill).length) {
    setInLocal(fill);
    console.log(`[baixamais] Faltava no .env: ${Object.keys(fill).join(", ")}. Gravado em .env.local (o .env não foi alterado).`);
  }
  const merged = { ...readDotEnv() };
  for (const [k, v] of Object.entries(merged)) if (v !== "" && !process.env[k]) process.env[k] = v;
  return Object.keys(fill).length > 0;
}
