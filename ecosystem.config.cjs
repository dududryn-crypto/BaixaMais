/**
 * PM2 — processos EXCLUSIVOS deste projeto (prefixo "faisca-").
 * Não use `pm2 restart all` / `pm2 delete all` na VPS: afetaria outros sistemas.
 * Use sempre: pm2 startOrReload ecosystem.config.cjs  (ou os nomes abaixo).
 */
const path = require("node:path");
const fs = require("node:fs");
const { parseEnv } = require("node:util");
const root = __dirname;

// Carrega o .env DESTE projeto (sem depender do ambiente global da VPS)
const envFile = path.join(root, ".env");
const fileEnv = fs.existsSync(envFile) ? parseEnv(fs.readFileSync(envFile, "utf8")) : {};
const port = fileEnv.PORT || "3210";

module.exports = {
  apps: [
    {
      name: "faisca-web",
      cwd: root,
      // Executa o JS do Next com o node (não o atalho .bin), funciona em Linux e Windows
      script: path.join(root, "node_modules/next/dist/bin/next"),
      args: ["start", "-H", "127.0.0.1", "-p", port],
      instances: 1,
      exec_mode: "fork",
      // escuta só em 127.0.0.1; o Nginx faz o proxy
      env: { ...fileEnv, NODE_ENV: "production", PORT: port, TZ: "America/Sao_Paulo" },
      max_memory_restart: "600M",
      out_file: path.join(root, "logs/web.out.log"),
      error_file: path.join(root, "logs/web.err.log"),
      time: true,
    },
    {
      name: "faisca-worker",
      cwd: root,
      script: path.join(root, "node_modules/tsx/dist/cli.mjs"),
      args: ["--tsconfig", "tsconfig.json", "workers/index.ts"],
      instances: 1,
      env: { ...fileEnv, NODE_ENV: "production", TZ: "America/Sao_Paulo" },
      max_memory_restart: "400M",
      kill_timeout: 15000,
      out_file: path.join(root, "logs/worker.out.log"),
      error_file: path.join(root, "logs/worker.err.log"),
      time: true,
    },
  ],
};
