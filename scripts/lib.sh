#!/usr/bin/env bash
# Funções comuns. Todos os scripts operam SOMENTE sobre este projeto.
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"
red() { printf '\033[31m%s\033[0m\n' "$*"; }
green() { printf '\033[32m%s\033[0m\n' "$*"; }
yellow() { printf '\033[33m%s\033[0m\n' "$*"; }
need() { command -v "$1" >/dev/null 2>&1 || { red "Comando ausente: $1"; exit 1; }; }
load_env() {
  [ -f "$ROOT/.env" ] || { red "Arquivo .env não encontrado em $ROOT (copie de .env.example)."; exit 1; }
  set -a; # shellcheck disable=SC1091
  . "$ROOT/.env"; set +a
}
install_deps() {
  # package-lock.json é gerado no primeiro `npm install`; versione-o para builds reproduzíveis
  if [ -f "$ROOT/package-lock.json" ]; then npm ci --include=dev; else npm install --include=dev; fi
}
