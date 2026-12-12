#!/usr/bin/env bash
# Deploy/atualização isolado. Recarrega apenas os processos faisca-* do PM2.
# Uso: bash scripts/deploy.sh
source "$(dirname "$0")/lib.sh"
need pm2
load_env
bash "$ROOT/scripts/backup.sh"
install_deps
npx prisma generate
npx prisma migrate deploy
npm run build
mkdir -p logs
pm2 startOrReload ecosystem.config.cjs --update-env
pm2 save
sleep 4
bash "$ROOT/scripts/healthcheck.sh" && green "Deploy concluído." || { red "Health check falhou — veja logs/web.err.log"; exit 1; }
