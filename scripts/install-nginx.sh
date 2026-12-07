#!/usr/bin/env bash
# Instala o server block do domínio deste projeto, sem tocar em outros sites.
# Uso: sudo bash scripts/install-nginx.sh <dominio> [porta]
source "$(dirname "$0")/lib.sh"
DOMAIN="${1:-}"; PORT="${2:-3210}"
[[ "$DOMAIN" =~ ^[a-z0-9.-]+$ ]] || { red "Uso: sudo bash scripts/install-nginx.sh <dominio> [porta]"; exit 1; }
[[ "$PORT" =~ ^[0-9]+$ ]] || { red "Porta inválida"; exit 1; }
TARGET="/etc/nginx/sites-available/faisca-${DOMAIN}.conf"
if grep -RIl -E "server_name[^;]*\b${DOMAIN//./\\.}\b" /etc/nginx/ 2>/dev/null | grep -v "$TARGET" | grep -q .; then
  red "Outro arquivo já usa server_name $DOMAIN. Abortando sem alterar nada."; exit 2
fi
mkdir -p /var/www/certbot-faisca
install -m 0644 deploy/nginx/faisca-proxy.conf /etc/nginx/snippets/faisca-proxy.conf
sed -e "s/\${DOMAIN}/$DOMAIN/g" -e "s/\${PORT}/$PORT/g" deploy/nginx/faisca.conf.template > "$TARGET.tmp"
[ -f "$TARGET" ] && cp "$TARGET" "$TARGET.bak.$(date +%s)"
mv "$TARGET.tmp" "$TARGET"
ln -sfn "$TARGET" "/etc/nginx/sites-enabled/faisca-${DOMAIN}.conf"
if nginx -t; then
  systemctl reload nginx && green "Nginx recarregado com o site $DOMAIN."
else
  red "nginx -t falhou: removendo o site novo para não afetar os demais."
  rm -f "/etc/nginx/sites-enabled/faisca-${DOMAIN}.conf"; exit 1
fi
echo "Próximo passo (SSL): sudo certbot --nginx -d $DOMAIN --redirect"
