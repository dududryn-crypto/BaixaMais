#!/usr/bin/env node
/**
 * Inicia o Next.js (dev | start) na porta do projeto, sem sintaxe de shell.
 * Substitui `next start -p ${PORT:-3210}`, que não funciona no PowerShell/cmd.
 *
 * Porta: variável PORT do ambiente > PORT do .env > 3210.
 * (O Next não lê PORT do .env sozinho, porque o servidor sobe antes de carregar o .env.)
 * Só PORT é lido aqui; o restante do .env continua sendo carregado pelo próprio Next.
 *
 * Uso: node scripts/node/next.mjs dev | start [argumentos extras do next]
 */
import { spawn, spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { createRequire } from "node:module";
import { ROOT, envValue } from "./env.mjs";

const [mode, ...extra] = process.argv.slice(2);
if (mode !== "dev" && mode !== "start") {
  console.error("Uso: node scripts/node/next.mjs <dev|start> [args]");
  process.exit(1);
}

const port = envValue("PORT", "3210");
if (!/^\d{2,5}$/.test(port)) {
  console.error(`PORT inválida: "${port}"`);
  process.exit(1);
}

const require = createRequire(import.meta.url);
const nextBin = require.resolve("next/dist/bin/next", { paths: [ROOT] });
// `npm start` sem build: em vez de falhar com "Could not find a production build",
// executa o build primeiro (uma única vez) e só então inicia.
if (mode === "start" && !existsSync(join(ROOT, ".next", "BUILD_ID"))) {
  console.log("[baixamais] Nenhum build de produção encontrado em .next — executando `npm run build` antes de iniciar...");
  const npm = process.platform === "win32" ? "npm.cmd" : "npm";
  const isWin = process.platform === "win32";
  const b = spawnSync(isWin ? `${npm} run build` : npm, isWin ? [] : ["run", "build"], { cwd: ROOT, stdio: "inherit", shell: isWin });
  if (b.status !== 0) {
    console.error("[baixamais] O build falhou; o servidor de produção não foi iniciado. Corrija os erros acima e rode `npm run build`.");
    process.exit(b.status ?? 1);
  }
}

// Avisa (sem derrubar) se a porta já estiver ocupada por outro processo
await new Promise((resolveCheck) => {
  import("node:net").then(({ createServer }) => {
    const srv = createServer();
    srv.once("error", (e) => {
      if (e.code === "EADDRINUSE") {
        console.error(`[baixamais] A porta ${port} já está em uso. Feche o outro processo ou use outra porta (ex.: no PowerShell  $env:PORT="3211"; npm.cmd run dev).`);
        process.exit(1);
      }
      resolveCheck();
    });
    srv.listen(Number(port), () => srv.close(resolveCheck));
  });
});

const args = [nextBin, mode, "-p", port, ...extra];

// Em produção escuta só em 127.0.0.1 (o Nginx faz o proxy), salvo se HOST for definido
const host = envValue("HOST", mode === "start" && process.env.NODE_ENV === "production" ? "127.0.0.1" : "");
if (host) args.push("-H", host);

const child = spawn(process.execPath, args, { cwd: ROOT, stdio: "inherit", env: process.env });
child.on("exit", (code, signal) => process.exit(code ?? (signal ? 1 : 0)));
for (const sig of ["SIGINT", "SIGTERM"]) process.on(sig, () => child.kill(sig));
