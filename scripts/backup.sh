#!/usr/bin/env bash
# Backup do banco DESTE projeto (pg_dump formato custom), com retenção.
# Cron sugerido (crontab do usuário da aplicação):
#   15 3 * * * cd /caminho/faisca && bash scripts/backup.sh >> logs/backup.log 2>&1
source "$(dirname "$0")/lib.sh"
need pg_dump
load_env
KEEP_DAYS="${BACKUP_KEEP_DAYS:-14}"
mkdir -p "$ROOT/backups"
FILE="$ROOT/backups/faisca-$(date +%Y%m%d-%H%M%S).dump"
# Remove o parâmetro ?schema=... que o pg_dump não entende
URL="${DATABASE_URL%%\?*}"
trap 'rm -f "$FILE"' ERR
pg_dump --format=custom --no-owner --file="$FILE" "$URL"
chmod 600 "$FILE"
find "$ROOT/backups" -name 'faisca-*.dump' -mtime +"$KEEP_DAYS" -delete
green "Backup: $FILE"
echo "Restaurar: pg_restore --clean --no-owner -d \"\$DATABASE_URL_SEM_SCHEMA\" $FILE"
