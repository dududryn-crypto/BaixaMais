#!/usr/bin/env node
/**
 * Diagnóstico completo do projeto (Windows, macOS e Linux).
 * Executa: instalação, Prisma, TypeScript, lint, testes, build, servidores dev e produção
 * com verificação HTTP real, Redis/PostgreSQL e workers. Tudo fica registrado em:
 *   logs/diagnostico-latest.txt  e  logs/diagnostico-latest.json
 *
 * Uso:
 *   npm.cmd run diagnostico                      (completo)
 *   npm.cmd run diagnostico -- --sem-install     (pula npm install)
 *   npm.cmd run diagnostico -- --subir-docker    (sobe PostgreSQL/Redis do docker-compose.dev.yml)
 *   npm.cmd run diagnostico -- --migrar          (aplica migrações pendentes + seed; não destrutivo)
 *   npm.cmd run diagnostico -- --db-local        (sobe o PostgreSQL embutido do projeto durante o teste)
 *   npm.cmd run diagnostico -- --ml-url=https://produto.mercadolivre.com.br/MLB-...  (testa a extração pela API)
 *
 * Não altera nada fora da pasta do projeto, não apaga dados e não encerra processos
 * que não tenham sido iniciados por ele.
 */
import { spawn, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, writeFileSync, appendFileSync, copyFileSync } from "node:fs";
import { connect, createServer } from "node:net";
import { dirname, join, parse } from "node:path";
import os from "node:os";
import { ensureEnv } from "./ensure-env.mjs";
import { ROOT, readDotEnv } from "./env.mjs";

const args = new Set(process.argv.slice(2));
const isWin = process.platform === "win32";
const npm = isWin ? "npm.cmd" : "npm";
const PORT = Number(process.env.PORT || readDotEnv().PORT || 3210);
const logsDir = join(ROOT, "logs");
mkdirSync(logsDir, { recursive: true });
const logFile = join(logsDir, "diagnostico-latest.txt");
writeFileSync(logFile, "");
const summary = { startedAt: new Date().toISOString(), platform: `${process.platform} ${os.release()}`, steps: [] };

const log = (s = "") => {
  process.stdout.write(s + "\n");
  appendFileSync(logFile, s + "\n");
};
const redact = (s) => s.replace(/(postgres(?:ql)?:\/\/[^:\s]+:)[^@\s]+@/gi, "$1***@").replace(/(sk-ant-[A-Za-z0-9_-]{6})[A-Za-z0-9_-]+/g, "$1***");

function run(name, cmd, cmdArgs, { timeoutMs = 15 * 60_000, allowFail = false } = {}) {
  log(`\n===== ${name} =====`);
  log(`$ ${cmd} ${cmdArgs.join(" ")}`);
  const t0 = Date.now();
  // No Windows, .cmd exige shell; passamos a linha inteira (argumentos fixos, sem entrada externa)
  // para evitar o aviso DEP0190 do Node 24 sobre args + shell.
  const r = spawnSync(isWin ? [cmd, ...cmdArgs].join(" ") : cmd, isWin ? [] : cmdArgs, {
    cwd: ROOT,
    encoding: "utf8",
    timeout: timeoutMs,
    shell: isWin,
    env: { ...process.env, FORCE_COLOR: "0", NO_COLOR: "1", CI: "1" },
    maxBuffer: 64 * 1024 * 1024,
  });
  const out = redact(`${r.stdout ?? ""}${r.stderr ?? ""}`).trimEnd();
  log(out.length > 60_000 ? `${out.slice(0, 20_000)}\n... (${out.length} caracteres, truncado) ...\n${out.slice(-35_000)}` : out);
  const ok = r.status === 0;
  const status = r.error ? `erro: ${r.error.message}` : `código ${r.status}`;
  log(`----- ${name}: ${ok ? "OK" : "FALHOU"} (${status}, ${((Date.now() - t0) / 1000).toFixed(1)} s)`);
  summary.steps.push({ name, ok, status, seconds: Math.round((Date.now() - t0) / 1000), allowFail });
  return { ok, out };
}

function tcp(host, port, timeoutMs = 2000) {
  return new Promise((resolve) => {
    const s = connect({ host, port });
    const done = (v) => {
      s.destroy();
      resolve(v);
    };
    s.setTimeout(timeoutMs, () => done(false));
    s.once("connect", () => done(true));
    s.once("error", () => done(false));
  });
}

function portFree(port) {
  return new Promise((resolve) => {
    const srv = createServer();
    srv.once("error", () => resolve(false));
    srv.listen(port, () => srv.close(() => resolve(true)));
  });
}

function hostPort(url, defPort) {
  try {
    const u = new URL(url);
    return { host: u.hostname, port: Number(u.port || defPort) };
  } catch {
    return null;
  }
}

function killTree(child) {
  if (!child || child.exitCode !== null) return;
  if (isWin) spawnSync("taskkill", ["/pid", String(child.pid), "/T", "/F"], { stdio: "ignore" }); // sem shell: sem DEP0190
  else child.kill("SIGTERM");
}

async function httpCheck(path, timeoutMs = 60_000) {
  const url = `http://localhost:${PORT}${path}`;
  try {
    const res = await fetch(url, { redirect: "manual", signal: AbortSignal.timeout(timeoutMs) });
    const body = await res.text();
    const title = /<title>([^<]*)<\/title>/i.exec(body)?.[1] ?? "";
    const h1 = /<h1[^>]*>([\s\S]*?)<\/h1>/i.exec(body)?.[1]?.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim() ?? "";
    return { url, status: res.status, location: res.headers.get("location"), title, h1, snippet: body.slice(0, 300).replace(/\s+/g, " ") };
  } catch (e) {
    return { url, status: 0, error: e.message };
  }
}

async function serverTest(label, mode, extraWaitMs) {
  log(`\n===== Servidor ${label} (porta ${PORT}) =====`);
  if (!(await portFree(PORT))) {
    log(`Porta ${PORT} OCUPADA por outro processo — teste não executado (nenhum processo foi encerrado).`);
    summary.steps.push({ name: `servidor ${label}`, ok: false, status: "porta ocupada" });
    return;
  }
  const child = spawn(process.execPath, [join(ROOT, "scripts/node/next.mjs"), mode], {
    cwd: ROOT,
    env: { ...process.env, FORCE_COLOR: "0" },
  });
  let output = "";
  child.stdout.on("data", (d) => (output += d));
  child.stderr.on("data", (d) => (output += d));
  const deadline = Date.now() + extraWaitMs;
  let up = false;
  while (Date.now() < deadline && child.exitCode === null) {
    if (await tcp("127.0.0.1", PORT, 1000)) {
      up = true;
      break;
    }
    await new Promise((r) => setTimeout(r, 1500));
  }
  const results = [];
  if (up) {
    for (const p of ["/", "/api/health", "/admin/login", "/ofertas", "/robots.txt"]) {
      const r = await httpCheck(p, mode === "dev" ? 180_000 : 30_000);
      results.push(r);
      log(`GET ${r.url} -> ${r.status}${r.location ? ` (redireciona para ${r.location})` : ""}${r.title ? ` | título: ${r.title}` : ""}${r.h1 ? ` | h1: ${r.h1}` : ""}${r.error ? ` | erro: ${r.error}` : ""}`);
    }
  } else {
    log(child.exitCode !== null ? `O processo terminou sozinho (código ${child.exitCode}).` : "O servidor não abriu a porta dentro do tempo limite.");
  }
  killTree(child);
  await new Promise((r) => setTimeout(r, 1500));
  log("--- saída do servidor ---");
  log(redact(output).slice(-30_000));
  const home = results.find((r) => r.url.endsWith(`:${PORT}/`));
  const ok = Boolean(home && home.status === 200);
  summary.steps.push({ name: `servidor ${label}`, ok, status: home ? `HTTP ${home.status}` : "sem resposta", http: results });
  log(`----- Servidor ${label}: ${ok ? "OK (HTTP 200 em /)" : "FALHOU"}`);
}

// ---------------------------------------------------------------------------

log(`Diagnóstico BaixaMais — ${new Date().toLocaleString("pt-BR")}`);
log(`Pasta: ${ROOT}`);
log(`Sistema: ${summary.platform} | Node ${process.version}`);

run("Versões", npm, ["--version"]);
run("npm: ignore-scripts", npm, ["config", "get", "ignore-scripts"], { allowFail: true });

// Lockfiles em pastas acima (causa do aviso de "workspace root")
log("\n===== Lockfiles fora do projeto (somente leitura) =====");
let dir = dirname(ROOT);
const root = parse(ROOT).root;
while (true) {
  for (const f of ["package-lock.json", "yarn.lock", "pnpm-lock.yaml", "package.json"]) {
    if (existsSync(join(dir, f))) log(`encontrado: ${join(dir, f)}`);
  }
  if (dir === root) break;
  dir = dirname(dir);
}

// .env (somente presença/tamanho — valores não são registrados)
log("\n===== .env (sem valores) =====");
ensureEnv();
const dotenv = readDotEnv();
if (!existsSync(join(ROOT, ".env"))) log(".env NÃO EXISTE — rode: npm.cmd run setup:env");
for (const k of ["AUTH_SECRET", "DATABASE_URL", "REDIS_URL", "APP_URL", "ADMIN_EMAIL", "ADMIN_PASSWORD", "NODE_ENV", "ML_CLIENT_ID", "ANTHROPIC_API_KEY"]) {
  const v = dotenv[k];
  log(`${k}: ${v === undefined ? "ausente" : v === "" ? "VAZIO" : `definido (${v.length} caracteres)`}`);
}

// Serviços
log("\n===== Serviços =====");
const db = hostPort(dotenv.DATABASE_URL ?? "", 5432);
const rd = hostPort(dotenv.REDIS_URL ?? "", 6379);
const dockerV = spawnSync(isWin ? "docker --version" : "docker", isWin ? [] : ["--version"], { encoding: "utf8", shell: isWin });
log(`Docker: ${dockerV.status === 0 ? dockerV.stdout.trim() : "não encontrado"}`);
if (args.has("--subir-docker") && dockerV.status === 0) {
  run("Subir PostgreSQL e Redis (docker-compose.dev.yml)", "docker", ["compose", "-f", "docker-compose.dev.yml", "up", "-d"], { allowFail: true });
  await new Promise((r) => setTimeout(r, 5000));
}
let dbLocal = null;
if (args.has("--db-local") && db) {
  log("\n===== Banco embutido (npm run db:local) =====");
  if (!existsSync(join(ROOT, "node_modules", "embedded-postgres"))) run("npm install (para obter embedded-postgres)", npm, ["install", "--no-fund"], { timeoutMs: 30 * 60_000 });
  dbLocal = spawn(process.execPath, [join(ROOT, "scripts/node/db-local.mjs")], { cwd: ROOT, env: process.env });
  let dbOut = "";
  dbLocal.stdout.on("data", (d) => (dbOut += d));
  dbLocal.stderr.on("data", (d) => (dbOut += d));
  const until = Date.now() + 180_000;
  while (Date.now() < until && dbLocal.exitCode === null && !/PostgreSQL pronto/.test(dbOut)) await new Promise((r) => setTimeout(r, 1000));
  log(redact(dbOut).trim() || "(sem saída)");
  log(`----- Banco embutido: ${/PostgreSQL pronto/.test(dbOut) ? "OK" : "FALHOU"}`);
  summary.steps.push({ name: "banco embutido (db:local)", ok: /PostgreSQL pronto/.test(dbOut), status: dbLocal.exitCode === null ? "rodando" : `encerrou ${dbLocal.exitCode}` });
}
const dbUp = db ? await tcp(db.host, db.port) : false;
const redisUp = rd ? await tcp(rd.host, rd.port) : false;
log(`PostgreSQL ${db ? `${db.host}:${db.port}` : "(DATABASE_URL inválida)"}: ${dbUp ? "porta acessível" : "SEM RESPOSTA"}`);
log(`Redis ${rd ? `${rd.host}:${rd.port}` : "(REDIS_URL inválida)"}: ${redisUp ? "porta acessível" : "SEM RESPOSTA"}`);
for (const p of [5432, 55432, 6379, 56379]) log(`  porta local ${p}: ${(await tcp("127.0.0.1", p, 800)) ? "em uso (algum serviço responde)" : "livre"}`);
log(`Porta da aplicação ${PORT}: ${(await portFree(PORT)) ? "livre" : "OCUPADA"}`);
summary.services = { postgres: dbUp, redis: redisUp, docker: dockerV.status === 0 };

// Versões publicadas (para decidir atualizações de segurança com base no registro real)
log("\n===== Versões publicadas no registro npm (informativo) =====");
for (const spec of ["next@15.5", "react@19.1", "vitest@4", "zod@4", "bullmq@5", "postcss@8", "sharp@0.35", "effect@3", "deepmerge-ts@8", "prisma@6", "eslint-config-next@15.5", "embedded-postgres"]) {
  const v = spawnSync(isWin ? `${npm} view ${spec} version --json` : npm, isWin ? [] : ["view", spec, "version", "--json"], { cwd: ROOT, encoding: "utf8", shell: isWin });
  let out = (v.stdout || v.stderr || "").trim();
  try {
    const parsed = JSON.parse(out);
    out = Array.isArray(parsed) ? `${parsed.length} versões, mais recente ${parsed.at(-1)}` : String(parsed);
  } catch {
    out = out.split("\n")[0];
  }
  log(`${spec}: ${out}`);
}

// Dependências
if (!args.has("--sem-install")) run("npm install", npm, ["install", "--no-fund"], { timeoutMs: 30 * 60_000 });

// Scripts de instalação (npm 11 allowScripts): aprovamos apenas os necessários.
//  - prisma, @prisma/client, @prisma/engines: baixam/geram o motor do Prisma (obrigatório)
//  - esbuild: valida o binário usado por tsx (worker/seed) e vitest
//  - @tailwindcss/oxide: binário nativo do Tailwind CSS 4
// NÃO aprovados: sharp (otimizador de imagens, desativado em next.config.ts) e
// msgpackr-extract (aceleração opcional do BullMQ; exige ferramentas de compilação C++).
//  - @embedded-postgres/<plataforma>: prepara os binários do PostgreSQL embutido (npm run db:local)
const APPROVED = ["prisma", "@prisma/client", "@prisma/engines", "esbuild", "@tailwindcss/oxide", `@embedded-postgres/${process.platform === "win32" ? "windows" : process.platform}-${process.arch}`];
for (const pkg of APPROVED) run(`Aprovar script de instalação: ${pkg}`, npm, ["install-scripts", "approve", pkg], { allowFail: true });
run("Scripts de instalação (situação)", npm, ["install-scripts", "ls"], { allowFail: true });
run("Executar scripts aprovados (npm rebuild)", npm, ["rebuild", ...APPROVED], { allowFail: true, timeoutMs: 10 * 60_000 });
run("Pacotes deprecated (árvore)", npm, ["ls", "cron-parser", "uuid", "node-abort-controller", "--all"], { allowFail: true });
run("Versões instaladas", npm, ["ls", "next", "react", "react-dom", "prisma", "@prisma/client", "bullmq", "typescript", "eslint", "tailwindcss"], { allowFail: true });
const audit = spawnSync(isWin ? `${npm} audit --json` : npm, isWin ? [] : ["audit", "--json"], { cwd: ROOT, encoding: "utf8", shell: isWin, maxBuffer: 64 * 1024 * 1024 });
writeFileSync(join(logsDir, "audit-latest.json"), audit.stdout || audit.stderr || "");
run("npm audit (resumo)", npm, ["audit"], { allowFail: true });

// Prisma
run("Prisma generate", npm, ["exec", "--", "prisma", "generate"]);
run("Prisma validate", npm, ["exec", "--", "prisma", "validate"]);
if (dbUp) {
  if (args.has("--migrar")) {
    run("Prisma migrate deploy (não destrutivo)", npm, ["exec", "--", "prisma", "migrate", "deploy"], { allowFail: true });
    run("Seed (idempotente)", npm, ["run", "db:seed"], { allowFail: true });
  }
  run("Prisma migrate status (somente leitura)", npm, ["exec", "--", "prisma", "migrate", "status"], { allowFail: true });
} else log("\n(PostgreSQL inacessível: migrate status/deploy não executados)");

// Qualidade
run("TypeScript (tsc --noEmit)", npm, ["run", "typecheck"]);
run("Lint (eslint)", npm, ["run", "lint"]);
run("Testes unitários", npm, ["run", "test:unit"]);
run("Build de produção", npm, ["run", "build"], { timeoutMs: 30 * 60_000 });

// Integrações externas (só quando configuradas)
if (dotenv.OPENAI_API_KEY && dotenv.OPENAI_MODEL) run("Teste da OpenAI (chamada mínima)", npm, ["run", "ia:testar"], { allowFail: true, timeoutMs: 3 * 60_000 });
else log("\n(OpenAI não testada: defina OPENAI_API_KEY e OPENAI_MODEL no .env)");
const mlUrl = [...args].find((a) => a.startsWith("--ml-url="))?.slice(9);
if (mlUrl && /^https:\/\/[a-z0-9.-]*mercadoli(vre|bre)\.com/i.test(mlUrl)) run("Teste de extração do Mercado Livre", npm, ["run", "ml:testar", "--", `"${mlUrl}"`], { allowFail: true });

// Servidores — produção primeiro: o `next dev` reaproveita a pasta .next e descarta o build
if (existsSync(join(ROOT, ".next", "BUILD_ID"))) await serverTest("de produção (npm start)", "start", 90_000);
await serverTest("de desenvolvimento (npm run dev)", "dev", 240_000);
log("\n(Observação: após `npm run dev`, rode `npm run build` de novo antes de `npm start`; o start faz isso sozinho se precisar.)");

// Worker
log("\n===== Worker (20 s) =====");
if (redisUp && dbUp) {
  const { createRequire } = await import("node:module");
  const tsxCli = createRequire(import.meta.url).resolve("tsx/cli", { paths: [ROOT] });
  const w = spawn(process.execPath, [tsxCli, "--tsconfig", "tsconfig.json", "workers/index.ts"], { cwd: ROOT, env: process.env });
  let wout = "";
  w.stdout.on("data", (d) => (wout += d));
  w.stderr.on("data", (d) => (wout += d));
  await new Promise((r) => setTimeout(r, 20_000));
  const alive = w.exitCode === null;
  killTree(w);
  log(redact(wout).slice(-15_000));
  const ok = alive && /filas ativas/.test(wout);
  log(`----- Worker: ${ok ? "OK (filas ativas)" : alive ? "rodando, mas sem confirmação" : `encerrou (código ${w.exitCode})`}`);
  summary.steps.push({ name: "worker", ok, status: alive ? "rodando" : `encerrou ${w.exitCode}` });
} else {
  log("Não executado: o worker precisa de PostgreSQL e Redis acessíveis.");
  summary.steps.push({ name: "worker", ok: false, status: "dependências indisponíveis" });
}

if (dbLocal) {
  killTree(dbLocal);
  log("\n(Banco embutido iniciado pelo diagnóstico foi encerrado. Para usar: npm.cmd run db:local)");
}

summary.finishedAt = new Date().toISOString();
writeFileSync(join(logsDir, "diagnostico-latest.json"), JSON.stringify(summary, null, 2));
copyFileSync(logFile, join(logsDir, `diagnostico-${summary.startedAt.replace(/[:.]/g, "-")}.txt`));
log("\n===== RESUMO =====");
for (const s of summary.steps) log(`${s.ok ? "OK    " : s.allowFail ? "AVISO " : "FALHOU"} ${s.name} (${s.status})`);
log(`\nLog completo: ${logFile}`);
