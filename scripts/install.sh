#!/usr/bin/env bash
# Instalação/atualização da aplicação: dependências, Prisma, migrações, seed e build.
# Uso: bash scripts/install.sh
source "$(dirname "$0")/lib.sh"
need node; need npm
load_env
[ "${#AUTH_SECRET}" -ge 32 ] || { red "AUTH_SECRET precisa ter 32+ caracteres (openssl rand -base64 48)"; exit 1; }
mkdir -p logs backups
echo "== Dependências"; install_deps
echo "== Prisma"; npx prisma generate
echo "== Migrações"; npx prisma migrate deploy
echo "== Seed (idempotente)"; npm run db:seed
echo "== Build"; npm run build
green "Instalação concluída."
