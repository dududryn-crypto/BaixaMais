#!/usr/bin/env node
/**
 * PostgreSQL LOCAL embutido no projeto (pacote embedded-postgres), para desenvolvimento
 * sem Docker e sem instalar PostgreSQL no sistema.
 *
 *  - Binários: dentro de node_modules (pacote @embedded-postgres/<plataforma>)
 *  - Dados:    .postgres-data/ na raiz do projeto (ignorado pelo Git)
 *  - Conexão:  lida do DATABASE_URL do .env (host 127.0.0.1/localhost, porta, usuário, senha, banco)
 *
 * Uso:
 *   npm run db:local            inicia o banco e fica rodando (Ctrl+C para parar)
 *   npm run db:local -- --setup inicia, aplica migrações (não destrutivo) e o seed, e continua rodando
 *
 * Não toca em nenhum outro PostgreSQL da máquina: usa uma porta própria (padrão 55432).
 */
import { spawn, spawnSync } from "node:child_process";
import { existsSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { connect } from "node:net";
import { join } from "node:path";
import { ROOT, envValue } from "./env.mjs";

let EmbeddedPostgres;
try {
  ({ default: EmbeddedPostgres } = await import("embedded-postgres"));
} catch {
  console.error("O pacote embedded-postgres não está instalado. Rode: npm install");
  process.exit(1);
}

const url = envValue("DATABASE_URL");
let cfg;
try {
  const u = new URL(url);
  if (!["127.0.0.1", "localhost"].includes(u.hostname)) throw new Error("host");
  cfg = {
    port: Number(u.port || 5432),
    user: decodeURIComponent(u.username),
    password: decodeURIComponent(u.password),
    database: u.pathname.replace(/^\//, ""),
  };
} catch {
  console.error(
    "DATABASE_URL precisa apontar para 127.0.0.1 ou localhost para usar o banco local.\n" +
      "Exemplo: DATABASE_URL=postgresql://faisca:faisca-dev@127.0.0.1:55432/faisca_ofertas?schema=public",
  );
  process.exit(1);
}
if (!cfg.user || !cfg.password || !cfg.database) {
  console.error("DATABASE_URL deve conter usuário, senha e nome do banco.");
  process.exit(1);
}

const dataDir = join(ROOT, ".postgres-data");

/** A porta já responde? (ex.: o banco ficou aberto em outra janela) */
function portOpen(port) {
  return new Promise((resolve) => {
    const s = connect({ host: "127.0.0.1", port });
    s.setTimeout(1500, () => (s.destroy(), resolve(false)));
    s.once("connect", () => (s.destroy(), resolve(true)));
    s.once("error", () => resolve(false));
  });
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Conexão real (login + SELECT 1). Porta aberta sem isso = processo travado. */
async function pgAnswers() {
  try {
    const { default: pgLib } = await import("pg");
    const client = new pgLib.Client({ host: "127.0.0.1", port: cfg.port, user: cfg.user, password: cfg.password, database: "postgres", connectionTimeoutMillis: 4000 });
    await client.connect();
    await client.query("SELECT 1");
    await client.end();
    return true;
  } catch (e) {
    return /password|autentica|authentication/i.test(String(e?.message)) ? "auth" : false;
  }
}

/** PowerShell sem problemas de aspas: comando em Base64 (UTF-16LE) */
function ps(command) {
  const enc = Buffer.from(command, "utf16le").toString("base64");
  const r = spawnSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-EncodedCommand", enc], { encoding: "utf8", timeout: 20_000 });
  return (r.stdout ?? "").trim();
}

/** Windows: PID que está ESCUTANDO na porta (netstat não depende de PowerShell nem de admin) */
function listeningPid(port) {
  const r = spawnSync("netstat", ["-ano", "-p", "TCP"], { encoding: "utf8", timeout: 15_000 });
  for (const line of (r.stdout ?? "").split(/\r?\n/)) {
    const cols = line.trim().split(/\s+/);
    if (cols.length >= 5 && /LISTEN|OUVINDO|ESCUTA/i.test(cols[3] ?? "") && new RegExp(`:${port}$`).test(cols[1] ?? "")) return cols[4];
  }
  return null;
}

/** Windows: { pid, name, path } de quem está na porta */
function portOwnerWin(port) {
  const pid = listeningPid(port);
  if (!pid || !/^\d+$/.test(pid)) return null;
  const t = spawnSync("tasklist", ["/FI", `PID eq ${pid}`, "/FO", "CSV", "/NH"], { encoding: "utf8" });
  const name = /^"([^"]+)"/.exec((t.stdout ?? "").trim())?.[1] ?? "";
  const path = ps(`(Get-Process -Id ${pid} -ErrorAction SilentlyContinue).Path`);
  return { pid, name, path };
}

/**
 * Encerra os PostgreSQL embutidos deste projeto (desta pasta ou de outra cópia dela).
 * Usa o CIM (caminho do executável + linha de comando), que funciona mesmo quando o
 * processo principal já morreu e só sobraram processos filhos segurando a porta.
 */
function killProjectPostgres() {
  if (process.platform === "win32") {
    ps(
      "Get-CimInstance Win32_Process -Filter \"Name='postgres.exe'\" | " +
        "Where-Object { ($_.ExecutablePath + ' ' + $_.CommandLine) -match 'embedded-postgres|postgres-data' } | " +
        "ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }",
    );
    const o = portOwnerWin(cfg.port);
    if (o && /postgres/i.test(o.name)) spawnSync("taskkill", ["/PID", o.pid, "/T", "/F"], { stdio: "ignore" });
  } else {
    spawnSync("pkill", ["-f", dataDir], { stdio: "ignore" });
  }
}

/**
 * A porta está com um PostgreSQL embutido de outra cópia deste projeto (ex.: a pasta antiga
 * faisca-ofertas, que usa a mesma porta)? Então encerra só ele. Outros programas nunca são
 * encerrados: só informamos o nome e o PID.
 */
function freePortFromOldCopy(port) {
  if (process.platform !== "win32") return null;
  const owner = portOwnerWin(port);
  if (!owner) return null;
  const isPostgres = /postgres/i.test(owner.name);
  const ours = isPostgres && (/@embedded-postgres/i.test(owner.path) || /fa[ií]sca|baixamais/i.test(owner.path) || !owner.path);
  if (!ours) return { killed: false, owner };
  spawnSync("taskkill", ["/PID", owner.pid, "/T", "/F"], { stdio: "ignore" });
  if (owner.path) {
    const exe = owner.path.replace(/'/g, "''");
    ps(`Get-Process postgres -ErrorAction SilentlyContinue | Where-Object { $_.Path -eq '${exe}' } | Stop-Process -Force`);
  }
  return { killed: true, owner };
}

const recentLog = [];
const firstRun = !existsSync(join(dataDir, "PG_VERSION"));
const pg = new EmbeddedPostgres({
  databaseDir: dataDir,
  user: cfg.user,
  password: cfg.password,
  port: cfg.port,
  persistent: true,
  // Sem isto o Windows em português cria o banco em WIN1252, que não aceita emoji
  initdbFlags: ["--encoding=UTF8"],
  // Guarda as últimas linhas do PostgreSQL para mostrar o motivo se ele não subir
  onLog: (m) => {
    recentLog.push(String(m ?? "").trim());
    if (recentLog.length > 15) recentLog.shift();
  },
  onError: (m) => {
    const s = String(m ?? "").trim();
    if (s) console.error(`[postgres] ${s}`);
  },
});

let external = false;
if (await portOpen(cfg.port)) {
  const ok = await pgAnswers();
  if (ok === true) {
    // Já existe um banco funcionando nesta porta (outra janela do db:local): reutiliza
    external = true;
    console.log(`[db-local] Já existe um PostgreSQL funcionando na porta ${cfg.port}; usando ele.`);
  } else if (ok === "auth") {
    // Senha diferente: costuma ser o banco da pasta antiga do projeto aberto na mesma porta
    const o = process.platform === "win32" ? portOwnerWin(cfg.port) : null;
    const otherCopy = o && !o.path.toLowerCase().startsWith(ROOT.toLowerCase()) ? freePortFromOldCopy(cfg.port) : null;
    if (otherCopy?.killed) {
      console.log(`[db-local] A porta estava com o banco de outra cópia do projeto (${otherCopy.owner.path}). Encerrado.`);
      for (let i = 0; i < 10 && (await portOpen(cfg.port)); i++) await sleep(1000);
    } else {
      console.error(`[db-local] O PostgreSQL da porta ${cfg.port} recusou o usuário/senha do DATABASE_URL. Confira a senha no .env.`);
      process.exit(1);
    }
  } else {
    console.log("[db-local] Encontrado um PostgreSQL travado de uma execução anterior; encerrando só ele...");
    killProjectPostgres();
    for (let i = 0; i < 10 && (await portOpen(cfg.port)); i++) await sleep(1000);
    if (await portOpen(cfg.port)) {
      const freed = freePortFromOldCopy(cfg.port);
      if (freed?.killed) {
        console.log(`[db-local] A porta estava com o banco de outra cópia do projeto (${freed.owner.path}). Encerrado.`);
        for (let i = 0; i < 10 && (await portOpen(cfg.port)); i++) await sleep(1000);
      }
      if (await portOpen(cfg.port)) {
        const o = freed?.owner;
        console.error(
          `[db-local] A porta ${cfg.port} continua ocupada${o ? (o.name ? ` pelo programa ${o.name} (PID ${o.pid}${o.path ? `, ${o.path}` : ""})` : ` por um processo já encerrado (PID ${o.pid}) que deixou a porta presa`) : " por outro programa"}. ` +
            "Feche esse programa (ou reinicie o computador) e rode de novo.",
        );
        process.exit(3);
      }
    }
  }
}
if (!external) {
  if (firstRun) {
    console.log(`[db-local] Criando o cluster em ${dataDir} (só na primeira vez)...`);
    await pg.initialise();
  }
  let started = false;
  for (let attempt = 1; attempt <= 4 && !started; attempt++) {
    try {
      await pg.start();
      started = true;
    } catch (e) {
      const pidFile = join(dataDir, "postmaster.pid");
      if ((await portOpen(cfg.port)) && (await pgAnswers()) === true) {
        external = true;
        started = true;
        break;
      }
      // Arquivo de trava que sobrou de um encerramento abrupto (a porta não responde = ninguém usando)
      if (existsSync(pidFile)) {
        try {
          rmSync(pidFile);
          console.log("[db-local] Removida trava antiga (postmaster.pid) de um encerramento anterior.");
        } catch {
          /* sem permissão: tenta de novo mesmo assim */
        }
      }
      if (attempt === 4) {
        console.error(`[db-local] Falha ao iniciar o PostgreSQL na porta ${cfg.port}: ${e?.message ?? "sem mensagem"}`);
        const why = recentLog.filter((l) => /FATAL|ERROR|could not|não foi|already|lock/i.test(l));
        if (why.length) console.error(`[db-local] Motivo informado pelo PostgreSQL:\n  ${why.join("\n  ")}`);
        console.error("Feche outras janelas com o banco aberto (ou reinicie o computador) e rode de novo.");
        process.exit(1);
      }
      console.log(`[db-local] O PostgreSQL ainda não subiu (tentativa ${attempt}/4); tentando de novo em 3 s...`);
      await sleep(3000);
    }
  }
}

for (const name of [cfg.database, "faisca_shadow"]) {
  try {
    await pg.createDatabase(name);
    console.log(`[db-local] Banco "${name}" criado.`);
  } catch {
    /* já existe */
  }
}
// Bancos criados antes desta correção estão em WIN1252: converte uma única vez, guardando o antigo
const { ensureUtf8 } = await import("./db-utf8.mjs");
await ensureUtf8(cfg, async (database) => {
  const u = new URL(url);
  u.pathname = `/${database}`;
  const prismaCli = createRequire(import.meta.url).resolve("prisma/build/index.js", { paths: [ROOT] });
  const child = spawn(process.execPath, [prismaCli, "migrate", "deploy"], { cwd: ROOT, env: { ...process.env, DATABASE_URL: u.toString() }, stdio: ["ignore", "ignore", "inherit"] });
  const code = await new Promise((resolve, reject) => child.on("error", reject).on("exit", resolve));
  if (code !== 0) throw new Error("as migrações falharam no banco novo");
});
console.log(`[db-local] PostgreSQL pronto em 127.0.0.1:${cfg.port} (banco ${cfg.database}). Ctrl+C para parar.`);

if (process.argv.includes("--setup")) {
  const isWin = process.platform === "win32";
  const run = (line) => spawnSync(line, { cwd: ROOT, stdio: "inherit", shell: true }).status;
  const npx = isWin ? "npx.cmd" : "npx";
  const npm = isWin ? "npm.cmd" : "npm";
  console.log("[db-local] Aplicando migrações pendentes (prisma migrate deploy — não apaga dados)...");
  if (run(`${npx} prisma migrate deploy`) === 0) {
    console.log("[db-local] Executando o seed (idempotente)...");
    run(`${npm} run db:seed`);
  }
  console.log(`[db-local] Pronto. O banco continua rodando; em outro terminal: ${npm} run dev`);
}

let stopping = false;
const stop = async () => {
  if (stopping) return;
  stopping = true;
  console.log("\n[db-local] Encerrando o PostgreSQL...");
  try {
    if (!external) await pg.stop();
  } finally {
    process.exit(0);
  }
};
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
// Mantém o processo vivo
setInterval(() => {}, 1 << 30);
