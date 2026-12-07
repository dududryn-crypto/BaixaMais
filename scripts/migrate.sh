#!/usr/bin/env bash
# Aplica migrações pendentes SOMENTE no banco de DATABASE_URL deste projeto.
# Faz backup antes por segurança.
source "$(dirname "$0")/lib.sh"
load_env
bash "$ROOT/scripts/backup.sh"
npx prisma migrate deploy
green "Migrações aplicadas."
