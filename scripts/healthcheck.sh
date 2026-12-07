#!/usr/bin/env bash
# Consulta /api/health local. Código de saída != 0 se o app estiver fora.
# Cron opcional: */5 * * * * bash /caminho/faisca/scripts/healthcheck.sh || pm2 restart faisca-web
source "$(dirname "$0")/lib.sh"
load_env
URL="http://127.0.0.1:${PORT:-3210}/api/health"
if out=$(curl -fsS --max-time 10 "$URL"); then echo "$out"; else red "Falha em $URL"; exit 1; fi
