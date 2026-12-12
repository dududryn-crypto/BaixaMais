#!/usr/bin/env node
/**
 * Prepara o .env para desenvolvimento local, SEM sobrescrever valores já preenchidos:
 *  - cria o .env a partir do .env.example se ele não existir;
 *  - gera AUTH_SECRET aleatório (64 caracteres hex) se estiver vazio (se estiver curto, só avisa);
 *  - preenche ADMIN_EMAIL/ADMIN_PASSWORD se estiverem vazios (a senha é mostrada UMA vez);
 *  - troca DATABASE_URL/SHADOW_DATABASE_URL/REDIS_URL apenas se ainda forem os
 *    exemplos antigos (com "troque-esta-senha" ou sem valor), apontando para o docker-compose.dev.yml.
 *  - com --port=NNNN, define PORT (e APP_URL/ML_REDIRECT_URI locais) para essa porta;
 *  - não altera DATABASE_URL se o banco embutido (.postgres-data) já existir.
 * Sempre faz backup do .env antes de alterar.  Uso: npm run setup:env [-- --port=3210]
 */
import { copyFileSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { randomBytes } from "node:crypto";
import { join } from "node:path";
import { ROOT } from "./env.mjs";

const envPath = join(ROOT, ".env");
const examplePath = join(ROOT, ".env.example");

// Modelo: .env.example (ou a cópia em scripts/node/env-template.txt, se o .env.example faltar)
const templatePath = existsSync(examplePath) ? examplePath : join(ROOT, "scripts", "node", "env-template.txt");
if (!existsSync(envPath)) {
  copyFileSync(templatePath, envPath);
  console.log(`Criado .env a partir de ${templatePath === examplePath ? ".env.example" : "scripts/node/env-template.txt"}.`);
}
if (!existsSync(examplePath)) copyFileSync(templatePath, examplePath);

const original = readFileSync(envPath, "utf8");
const eol = original.includes("\r\n") ? "\r\n" : "\n";
const lines = original.split(/\r?\n/);
const changes = [];
let shownPassword = null;

// O .env pode ter a mesma variável repetida (ex.: um bloco colado duas vezes). Quem lê o
// .env (Next, Prisma, scripts) usa a ÚLTIMA ocorrência; por isso lemos a última e gravamos em todas.
const isKey = (l, key) => new RegExp(`^\\s*${key}\\s*=`).test(l);
function get(key) {
  const line = lines.findLast((l) => isKey(l, key));
  if (!line) return undefined;
  return line.slice(line.indexOf("=") + 1).trim().replace(/^"(.*)"$/, "$1");
}
function set(key, value, reason) {
  if (get(key) === value && lines.filter((l) => isKey(l, key)).every((l) => l.slice(l.indexOf("=") + 1).trim().replace(/^"(.*)"$/, "$1") === value)) return;
  const line = `${key}=${value}`;
  let found = false;
  for (let i = 0; i < lines.length; i++) {
    if (isKey(lines[i], key)) {
      lines[i] = line;
      found = true;
    }
  }
  if (!found) lines.push(line);
  changes.push(`${key}: ${reason}`);
}

const secret = get("AUTH_SECRET");
if (!secret) set("AUTH_SECRET", randomBytes(32).toString("hex"), "gerado aleatoriamente (estava vazio)");
else if (secret.length < 32)
  console.warn("ATENÇÃO: AUTH_SECRET tem menos de 32 caracteres. Não foi alterado; substitua manualmente por um valor gerado com:\n  node -e \"console.log(require('crypto').randomBytes(32).toString('hex'))\"");

// Se o banco embutido (npm run db:local) já foi criado, ele usa o usuário/senha/porta do
// DATABASE_URL atual: trocar a URL quebraria o acesso. Nesse caso, não mexemos nela.
const localClusterExists = existsSync(join(ROOT, ".postgres-data", "PG_VERSION"));
const DEV_DB = "postgresql://faisca:faisca-dev@127.0.0.1:55432/faisca_ofertas?schema=public";
const DEV_SHADOW = "postgresql://faisca:faisca-dev@127.0.0.1:55432/faisca_shadow?schema=public";
const DEV_REDIS = "redis://127.0.0.1:56379/0";
const placeholder = (v) => !v || v.includes("troque-esta-senha");
if (localClusterExists) {
  if (!get("DATABASE_URL")) console.warn("ATENÇÃO: .postgres-data existe mas DATABASE_URL está vazio; defina a URL usada quando o banco local foi criado.");
} else {
  if (placeholder(get("DATABASE_URL"))) set("DATABASE_URL", DEV_DB, "apontado para o PostgreSQL local (porta 55432)");
  if (placeholder(get("SHADOW_DATABASE_URL"))) set("SHADOW_DATABASE_URL", DEV_SHADOW, "apontado para o PostgreSQL local (porta 55432)");
}
const redis = get("REDIS_URL");
if (!redis || redis === "redis://127.0.0.1:6379/7") set("REDIS_URL", DEV_REDIS, "apontado para o Redis do docker-compose.dev.yml");

// Porta: só muda quando pedida explicitamente (npm run setup:env -- --port=3210)
const portArg = process.argv.find((a) => a.startsWith("--port="))?.slice(7);
if (portArg) {
  if (!/^\d{2,5}$/.test(portArg)) {
    console.error(`Porta inválida: ${portArg}`);
    process.exit(1);
  }
  if (get("PORT") !== portArg) {
    set("PORT", portArg, "definida pelo parâmetro --port");
    const appUrl = get("APP_URL");
    if (!appUrl || /^http:\/\/localhost:\d+$/.test(appUrl)) set("APP_URL", `http://localhost:${portArg}`, "acompanha a porta local");
    const redirect = get("ML_REDIRECT_URI");
    if (redirect && /^http:\/\/localhost:\d+\//.test(redirect))
      set("ML_REDIRECT_URI", redirect.replace(/localhost:\d+/, `localhost:${portArg}`), "acompanha a porta local");
  }
}

if (!get("ADMIN_EMAIL")) set("ADMIN_EMAIL", "admin@faisca.local", "e-mail padrão de desenvolvimento");
if (!get("ADMIN_PASSWORD")) {
  shownPassword = `Fa${randomBytes(12).toString("base64url")}9`;
  set("ADMIN_PASSWORD", shownPassword, "senha aleatória gerada");
}

if (changes.length === 0) {
  console.log("Nada a alterar: o .env já está preenchido.");
  process.exit(0);
}

const backup = join(ROOT, `.env.backup-${new Date().toISOString().replace(/[:.]/g, "-")}`);
copyFileSync(envPath, backup);
writeFileSync(envPath, lines.join(eol));
console.log(`Backup do .env anterior: ${backup}`);
console.log("Alterações:");
for (const c of changes) console.log(`  - ${c}`);
if (shownPassword) {
  console.log(`\nLogin do painel (/admin): ${get("ADMIN_EMAIL")}  senha: ${shownPassword}`);
  console.log("Guarde esta senha. Ela vale após rodar `npm run db:seed`.");
}
