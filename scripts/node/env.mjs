// Leitura do .env sem depender do shell (funciona igual no Windows, macOS e Linux).
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { parseEnv } from "node:util";

export const ROOT = resolve(import.meta.dirname, "..", "..");

function parseFile(name) {
  const file = resolve(ROOT, name);
  return existsSync(file) ? parseEnv(readFileSync(file, "utf8")) : {};
}

/**
 * Variáveis do projeto: .env + .env.local (o .env.local tem prioridade, como no Next).
 * Valores vazios nunca apagam um valor preenchido do outro arquivo. Não altera process.env.
 */
export function readDotEnv() {
  const base = parseFile(".env");
  const local = parseFile(".env.local");
  const out = { ...base };
  for (const [k, v] of Object.entries(local)) if (v !== "" || out[k] === undefined) out[k] = v;
  return out;
}

/** Valor da variável: ambiente atual tem prioridade sobre o .env. */
export function envValue(name, fallback) {
  return process.env[name] || readDotEnv()[name] || fallback;
}
