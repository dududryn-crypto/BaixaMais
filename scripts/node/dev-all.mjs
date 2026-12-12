#!/usr/bin/env node
/**
 * Inicia processos de desenvolvimento SEPARADOS no mesmo terminal (Ctrl+C encerra todos).
 *   npm run dev:all     site + workers           (precisa de PostgreSQL e Redis)
 *   npm run dev:local   banco embutido + site + monitor de ofertas (não precisa de Docker nem Redis)
 *   npm run start:local igual ao dev:local, mas com o site em modo produção (build + next start)
 * Flags: --db (sobe o banco embutido antes), --sem-worker, --monitor (monitor sem Redis), --prod (next start em vez de next dev)
 * Se um processo cair, os outros continuam.
 */
import { spawn, spawnSync } from "node:child_process";
import { existsSync, readdirSync, statSync } from "node:fs";
import { createRequire } from "node:module";
import { connect } from "node:net";
import { join } from "node:path";
import { ROOT, envValue } from "./env.mjs";
import { ensureEnv, setInLocal } from "./ensure-env.mjs";

ensureEnv();

const flags = new Set(process.argv.slice(2));
const require = createRequire(import.meta.url);
const children = [];

function startProc(name, color, args) {
  const child = spawn(process.execPath, args, { cwd: ROOT, env: process.env });
  const prefix = (chunk) =>
    chunk
      .toString()
      .split(/\r?\n/)
      .filter((l) => l.length)
      .map((l) => `${color}[${name}]\x1b[0m ${l}`)
      .join("\n") + "\n";
  child.stdout.on("data", (c) => process.stdout.write(prefix(c)));
  child.stderr.on("data", (c) => process.stderr.write(prefix(c)));
  child.on("exit", (code) => console.log(`${color}[${name}]\x1b[0m encerrado (código ${code}).`));
  children.push(child);
  return child;
}

function portOpen(port) {
  return new Promise((resolve) => {
    const s = connect({ host: "127.0.0.1", port });
    s.once("connect", () => (s.destroy(), resolve(true)));
    s.once("error", () => resolve(false));
  });
}

/** Troca a porta do banco: vale já para esta execução e fica salva no .env.local (o .env não muda) */
function useDbPort(port) {
  const saved = {};
  for (const k of ["DATABASE_URL", "SHADOW_DATABASE_URL"]) {
    const v = envValue(k, "");
    if (!v) continue;
    try {
      const u = new URL(v);
      u.port = String(port);
      process.env[k] = u.toString();
      saved[k] = u.toString();
    } catch {
      /* mantém */
    }
  }
  if (Object.keys(saved).length) setInLocal(saved);
}

async function startDb() {
  const db = startProc("db", "\x1b[35m", [join(ROOT, "scripts/node/db-local.mjs")]);
  // Espera o banco dizer que está pronto (porta aberta não basta: ele recusa conexões enquanto inicia)
  let ready = false;
  db.stdout.on("data", (c) => {
    if (/PostgreSQL pronto/.test(c.toString())) ready = true;
  });
  // Folga para a conversão do banco para UTF-8, que só acontece uma vez
  const deadline = Date.now() + 600_000;
  while (Date.now() < deadline && !ready && db.exitCode === null) await new Promise((r) => setTimeout(r, 500));
  return { ready, code: db.exitCode };
}

if (flags.has("--db")) {
  let dbPort = 55432;
  try {
    dbPort = Number(new URL(envValue("DATABASE_URL", "")).port || 5432);
  } catch {
    /* usa o padrão */
  }
  let r = await startDb();
  if (!r.ready && r.code === 3) {
    // Porta presa por um processo que não conseguimos encerrar: usa outra porta livre nesta execução
    for (let p = dbPort + 1; p <= dbPort + 20; p++) {
      if (await portOpen(p)) continue;
      console.log(`[baixamais] A porta ${dbPort} está presa; usando a porta ${p} para o banco (salvo em .env.local; o .env não muda).`);
      useDbPort(p);
      r = await startDb();
      break;
    }
  }
  if (!r.ready) {
    // Sem banco o site só mostraria "temporariamente indisponível": para aqui com o motivo
    console.error("[baixamais] O banco local não iniciou (motivo nas linhas [db] acima). O site NÃO foi iniciado. Reiniciar o computador libera portas presas.");
    for (const c of children) if (c.exitCode === null) c.kill("SIGINT");
    process.exit(1);
  }
  // Aplica migrações pendentes (não destrutivo: só cria o que falta, nunca apaga dados)
  console.log("[baixamais] Conferindo migrações do banco...");
  const prismaCli = require.resolve("prisma/build/index.js", { paths: [ROOT] });
  const mig = spawn(process.execPath, [prismaCli, "migrate", "deploy"], { cwd: ROOT, env: process.env, stdio: "inherit" });
  const code = await new Promise((r) => mig.on("exit", r));
  if (code !== 0) console.error("[baixamais] As migrações falharam (veja acima). O site pode dar erro até isso ser resolvido.");
}

// Modo produção sem build: compila ANTES de subir o monitor. No Windows, o monitor
// carrega o motor do Prisma (DLL) e trava o arquivo; o `prisma generate` do build
// falharia com EPERM se os dois rodassem ao mesmo tempo.
/** Arquivo mais recente do código (src, prisma, public, configs) — para saber se o build ficou velho */
function newestSourceMtime() {
  let newest = 0;
  const walk = (dir) => {
    let entries = [];
    try {
      entries = readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const e of entries) {
      const p = join(dir, e.name);
      if (e.isDirectory()) walk(p);
      else {
        try {
          newest = Math.max(newest, statSync(p).mtimeMs);
        } catch {
          /* ignora */
        }
      }
    }
  };
  for (const d of ["src", "public"]) walk(join(ROOT, d));
  for (const f of ["prisma/schema.prisma", "package.json", "next.config.ts", "tailwind.config.ts", "postcss.config.mjs"]) {
    try {
      newest = Math.max(newest, statSync(join(ROOT, f)).mtimeMs);
    } catch {
      /* ignora */
    }
  }
  return newest;
}
const buildId = join(ROOT, ".next", "BUILD_ID");
const buildStale = flags.has("--prod") && existsSync(buildId) && newestSourceMtime() > statSync(buildId).mtimeMs;
if (buildStale) console.log("[baixamais] O código mudou desde o último build — gerando um build novo...");
if (flags.has("--prod") && (buildStale || !existsSync(buildId))) {
  if (!buildStale) console.log("[baixamais] Nenhum build de produção encontrado — executando `npm run build` (só desta vez)...");
  const isWin = process.platform === "win32";
  const b = spawnSync(isWin ? "npm.cmd run build" : "npm", isWin ? [] : ["run", "build"], { cwd: ROOT, stdio: "inherit", shell: isWin, env: process.env });
  if (b.status !== 0) {
    console.error("[baixamais] O build falhou (veja acima). Se aparecer EPERM, feche outros terminais/servidores desta pasta e rode de novo.");
    for (const c of children) if (c.exitCode === null) c.kill("SIGINT");
    setTimeout(() => process.exit(b.status ?? 1), 4000);
    await new Promise(() => {});
  }
}

startProc("web", "\x1b[33m", [join(ROOT, "scripts/node/next.mjs"), flags.has("--prod") ? "start" : "dev"]);
if (flags.has("--monitor")) {
  const tsxCli = require.resolve("tsx/cli", { paths: [ROOT] });
  startProc("monitor", "\x1b[32m", [tsxCli, "--tsconfig", "tsconfig.json", "workers/monitor-lite.ts"]);
}
if (!flags.has("--sem-worker")) {
  const tsxCli = require.resolve("tsx/cli", { paths: [ROOT] });
  startProc("worker", "\x1b[36m", [tsxCli, "--tsconfig", "tsconfig.json", "workers/index.ts"]);
}

let stopping = false;
const stop = () => {
  if (stopping) return;
  stopping = true;
  // Encerra web/worker primeiro e o banco por último (ele faz shutdown limpo ao receber o sinal)
  for (const c of [...children].reverse()) if (c.exitCode === null) c.kill("SIGINT");
  setTimeout(() => process.exit(0), 6000);
};
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
