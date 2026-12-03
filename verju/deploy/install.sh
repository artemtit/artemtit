#!/usr/bin/env bash
# Установка/обновление «ВЕРЮ — НЕ ВЕРЮ» на VPS (Ubuntu/Debian).
# Запуск от root:  curl -fsSL <raw-url>/verju/deploy/install.sh | bash
# Повторный запуск = обновление до свежего кода ветки.
set -euo pipefail

REPO="${REPO:-https://github.com/artemtit/artemtit.git}"
BRANCH="${BRANCH:-ccr-5c4486ed-6amvvg}"
APP_DIR=/opt/verju
DATA_DIR=/var/lib/verju
APP_USER=verju
PORT=3001

log() { printf '\n\033[1;33m==> %s\033[0m\n' "$*"; }
die() { printf '\n\033[1;31mОшибка: %s\033[0m\n' "$*" >&2; exit 1; }

[ "$(id -u)" -eq 0 ] || die "запустите от root"
command -v apt-get >/dev/null || die "скрипт рассчитан на Ubuntu/Debian (apt-get)"

PUBLIC_IP="${PUBLIC_IP:-$(curl -fsS4 https://api.ipify.org 2>/dev/null || hostname -I | awk '{print $1}')}"
DOMAIN="${DOMAIN:-$(echo "$PUBLIC_IP" | tr . -).sslip.io}"

log "Пакеты: git, nginx, certbot"
export DEBIAN_FRONTEND=noninteractive
apt-get update -qq
apt-get install -y -qq ca-certificates curl git nginx certbot python3-certbot-nginx >/dev/null

if ! command -v node >/dev/null || [ "$(node -p 'process.versions.node.split(".")[0]')" -lt 20 ]; then
  log "Node.js 22"
  curl -fsSL https://deb.nodesource.com/setup_22.x | bash - >/dev/null
  apt-get install -y -qq nodejs >/dev/null
fi
echo "node $(node -v), npm $(npm -v)"

log "Пользователь и каталоги"
id "$APP_USER" >/dev/null 2>&1 || useradd --system --home "$APP_DIR" --shell /usr/sbin/nologin "$APP_USER"
mkdir -p "$DATA_DIR"
chown "$APP_USER:$APP_USER" "$DATA_DIR"

log "Код ($BRANCH)"
if [ -d "$APP_DIR/.git" ]; then
  git -C "$APP_DIR" fetch --depth 1 origin "$BRANCH"
  git -C "$APP_DIR" reset --hard FETCH_HEAD
else
  rm -rf "$APP_DIR"
  git clone --depth 1 -b "$BRANCH" "$REPO" "$APP_DIR"
fi
chown -R "$APP_USER:$APP_USER" "$APP_DIR"

log "Сборка"
cd "$APP_DIR/verju"
runuser -u "$APP_USER" -- env HOME="$APP_DIR" npm ci --no-audit --no-fund
runuser -u "$APP_USER" -- env HOME="$APP_DIR" npm run build

log "Сервис systemd"
cat > /etc/systemd/system/verju.service <<UNIT
[Unit]
Description=VERJU NE VERJU game server
After=network.target

[Service]
Type=simple
User=$APP_USER
WorkingDirectory=$APP_DIR/verju
Environment=NODE_ENV=production
Environment=PORT=$PORT
Environment=HOST=127.0.0.1
Environment=DATA_DIR=$DATA_DIR
ExecStart=/usr/bin/node server/dist/index.js
Restart=always
RestartSec=2
NoNewPrivileges=true
ProtectSystem=full
ProtectHome=true

[Install]
WantedBy=multi-user.target
UNIT
systemctl daemon-reload
systemctl enable verju >/dev/null 2>&1
systemctl restart verju

for i in $(seq 1 20); do
  curl -fsS "http://127.0.0.1:$PORT/api/health" >/dev/null 2>&1 && break
  sleep 1
done
curl -fsS "http://127.0.0.1:$PORT/api/health" >/dev/null || { journalctl -u verju -n 40 --no-pager; die "сервер игры не запустился"; }

log "nginx (WebSocket-прокси)"
cat > /etc/nginx/sites-available/verju <<NGINX
map \$http_upgrade \$connection_upgrade {
  default upgrade;
  ''      close;
}
server {
  listen 80 default_server;
  listen [::]:80 default_server;
  server_name $DOMAIN $PUBLIC_IP _;
  location / {
    proxy_pass http://127.0.0.1:$PORT;
    proxy_http_version 1.1;
    proxy_set_header Upgrade \$http_upgrade;
    proxy_set_header Connection \$connection_upgrade;
    proxy_set_header Host \$host;
    proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto \$scheme;
    proxy_read_timeout 3600s;
  }
}
NGINX
rm -f /etc/nginx/sites-enabled/default
ln -sf /etc/nginx/sites-available/verju /etc/nginx/sites-enabled/verju
nginx -t
systemctl enable nginx >/dev/null 2>&1
systemctl reload nginx || systemctl restart nginx

if command -v ufw >/dev/null && ufw status | grep -q "Status: active"; then
  log "Firewall: открываю 80/443"
  ufw allow 80/tcp >/dev/null
  ufw allow 443/tcp >/dev/null
fi

URL="http://$PUBLIC_IP"
log "HTTPS-сертификат для $DOMAIN"
if certbot --nginx -d "$DOMAIN" --non-interactive --agree-tos --register-unsafely-without-email --redirect >/tmp/verju-certbot.log 2>&1; then
  URL="https://$DOMAIN"
else
  echo "Сертификат не выдан (см. /tmp/verju-certbot.log). Игра доступна по HTTP."
fi

log "Готово"
echo "Игра: $URL"
echo "Логи: journalctl -u verju -f    Обновление: запустите этот скрипт ещё раз"
