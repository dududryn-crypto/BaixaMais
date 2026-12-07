#!/usr/bin/env bash
# Cria usuário e banco EXCLUSIVOS do projeto (não toca em outros bancos).
# Uso: sudo -u postgres bash scripts/setup-database.sh <usuario> <banco>
# A senha é pedida interativamente e não fica no histórico do shell.
set -euo pipefail
USER_NAME="${1:-faisca}"; DB_NAME="${2:-faisca_ofertas}"
[[ "$USER_NAME" =~ ^[a-z_][a-z0-9_]*$ && "$DB_NAME" =~ ^[a-z_][a-z0-9_]*$ ]] || { echo "Nomes inválidos"; exit 1; }
read -r -s -p "Senha para o usuário $USER_NAME: " PASS; echo
if psql -tAc "SELECT 1 FROM pg_roles WHERE rolname='$USER_NAME'" | grep -q 1; then
  echo "Usuário $USER_NAME já existe — mantido."
else
  psql -v ON_ERROR_STOP=1 -v pass="$PASS" -c "CREATE ROLE $USER_NAME LOGIN PASSWORD :'pass';" >/dev/null
  echo "Usuário $USER_NAME criado."
fi
if psql -tAc "SELECT 1 FROM pg_database WHERE datname='$DB_NAME'" | grep -q 1; then
  echo "Banco $DB_NAME já existe — mantido."
else
  psql -v ON_ERROR_STOP=1 -c "CREATE DATABASE $DB_NAME OWNER $USER_NAME;" >/dev/null
  psql -v ON_ERROR_STOP=1 -c "REVOKE ALL ON DATABASE $DB_NAME FROM PUBLIC;" >/dev/null
  echo "Banco $DB_NAME criado (somente $USER_NAME tem acesso)."
fi
echo "DATABASE_URL=postgresql://$USER_NAME:<senha>@127.0.0.1:5432/$DB_NAME?schema=public"
