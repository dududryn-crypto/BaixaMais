#!/usr/bin/env bash
# Verificação SOMENTE LEITURA da VPS antes do primeiro deploy.
# Não altera nada: só lista o que existe e aponta conflitos.
# Uso: bash scripts/vps-preflight.sh <dominio> [porta]
source "$(dirname "$0")/lib.sh"
DOMAIN="${1:-}"; PORT="${2:-${PORT:-3210}}"
[ -n "$DOMAIN" ] || { red "Uso: bash scripts/vps-preflight.sh <dominio> [porta]"; exit 1; }
problems=0

echo "== Node.js"; node -v || { red "Node não instalado"; problems=$((problems+1)); }
NODE_MAJOR=$(node -p 'process.versions.node.split(".")[0]' 2>/dev/null || echo 0)
[ "$NODE_MAJOR" -ge 20 ] || { red "Node >= 20.18 é necessário"; problems=$((problems+1)); }

echo "== Porta $PORT"
if ss -ltnH "( sport = :$PORT )" 2>/dev/null | grep -q .; then
  red "Porta $PORT JÁ ESTÁ EM USO:"; ss -ltnp "( sport = :$PORT )" 2>/dev/null || true; problems=$((problems+1))
else green "Livre"; fi
echo "Portas em uso (para escolher outra se preciso):"; ss -ltnH 2>/dev/null | awk '{print $4}' | sed 's/.*://' | sort -n | uniq | tr '\n' ' '; echo

echo "== PM2"
if command -v pm2 >/dev/null; then
  pm2 jlist 2>/dev/null | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{try{const l=JSON.parse(s);console.log("Processos existentes:",l.map(p=>p.name).join(", ")||"(nenhum)");if(l.some(p=>p.name.startsWith("faisca-")))console.log("ATENÇÃO: já existem processos faisca-*")}catch{console.log("não foi possível ler pm2 jlist")}})'
else yellow "PM2 não instalado (npm i -g pm2)"; fi

echo "== Nginx"
if command -v nginx >/dev/null; then
  if grep -RIl --include='*' -E "server_name[^;]*\b${DOMAIN//./\\.}\b" /etc/nginx/ 2>/dev/null | grep -v "faisca-${DOMAIN}.conf"; then
    red "O domínio $DOMAIN já aparece em outra configuração acima. NÃO prossiga sem revisar."; problems=$((problems+1))
  else green "Nenhum outro server block usa $DOMAIN"; fi
else yellow "Nginx não instalado"; fi

echo "== PostgreSQL"
command -v psql >/dev/null && psql --version || yellow "psql não encontrado"
echo "== Redis"
if command -v redis-cli >/dev/null; then
  redis-cli ping || yellow "Redis não respondeu"
  echo "Bancos Redis com chaves (use um índice livre em REDIS_URL, ex.: /7):"; redis-cli info keyspace 2>/dev/null | grep '^db' || echo "(nenhum)"
else yellow "redis-cli não encontrado"; fi

echo "== DNS"
getent hosts "$DOMAIN" || yellow "$DOMAIN ainda não resolve para este servidor"

echo "== Disco"; df -h "$ROOT" | tail -1

if [ "$problems" -gt 0 ]; then red "$problems problema(s) encontrado(s). Resolva antes do deploy."; exit 2; fi
green "Pré-verificação OK. Nada foi alterado."
