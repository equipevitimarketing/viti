#!/usr/bin/env bash
# Prepara a VPS (Ubuntu 22.04) e sobe os sistemas Viti. Pode rodar de novo sem estragar nada.
# Uso, como root na VPS:  bash infra/instalar-vps.sh   (de dentro de /opt/viti, já clonado)
set -euo pipefail
cd "$(dirname "$0")/.."
RAIZ=$(pwd)

echo "== Pacotes e atualizações automáticas de segurança"
export DEBIAN_FRONTEND=noninteractive
apt-get update -q
apt-get install -yq ca-certificates curl git ufw fail2ban unattended-upgrades openssl
dpkg-reconfigure -f noninteractive unattended-upgrades || true

echo "== Swap de 2 GB (folga para a VPS de 4 GB)"
if ! swapon --show | grep -q /swapfile; then
  fallocate -l 2G /swapfile && chmod 600 /swapfile && mkswap /swapfile && swapon /swapfile
  grep -q /swapfile /etc/fstab || echo '/swapfile none swap sw 0 0' >> /etc/fstab
  sysctl -w vm.swappiness=10 && echo 'vm.swappiness=10' > /etc/sysctl.d/99-viti.conf
fi

echo "== Firewall: só SSH (porta da HostGator), HTTP e HTTPS"
PORTA_SSH=$(ss -tlnp | awk '/sshd/ {split($4,a,":"); print a[length(a)]; exit}')
PORTA_SSH=${PORTA_SSH:-22022}
ufw allow "${PORTA_SSH}/tcp"
ufw allow 80/tcp && ufw allow 443/tcp && ufw allow 443/udp
ufw --force enable
systemctl enable --now fail2ban

echo "== Docker"
if ! command -v docker >/dev/null; then curl -fsSL https://get.docker.com | sh; fi
systemctl enable --now docker

echo "== Segredos (gerados uma vez, ficam só na VPS)"
if [ ! -f .env ]; then
  cat > .env <<EOT
MYSQL_PASSWORD=$(openssl rand -hex 24)
MYSQL_ROOT_PASSWORD=$(openssl rand -hex 24)
EOT
  chmod 600 .env
fi
. ./.env
APP_ENV=apps/content/server/.env
if [ ! -f "$APP_ENV" ]; then
  cat > "$APP_ENV" <<EOT
CORE_DATABASE_URL="mysql://viti:${MYSQL_PASSWORD}@mysql:3306/viti_core"
CONTENT_DATABASE_URL="mysql://viti:${MYSQL_PASSWORD}@mysql:3306/viti_content"
REDIS_URL="redis://redis:6379"
JWT_SECRET="$(openssl rand -hex 48)"
COOKIE_DOMAIN=".vitimarketing.com.br"
# Cole a chave da API do Claude aqui (só no servidor) e rode: docker compose up -d
ANTHROPIC_API_KEY=""
CLAUDE_MODEL="claude-opus-5-5"
PORT=3000
NODE_ENV=production
EOT
  chmod 600 "$APP_ENV"
fi

echo "== Subindo os containers"
docker compose up -d --build
echo "Pronto. Logs: docker compose logs -f content"
