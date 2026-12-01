#!/usr/bin/env bash
set -euo pipefail

# One-time initial Let's Encrypt certificate issuance for crm.inteleraai.com.
# Starts Nginx with temporary HTTP-only config, issues cert via webroot,
# then restores production HTTPS config and reloads Nginx.

DOMAIN="${DOMAIN:-crm.inteleraai.com}"
EMAIL="${CERTBOT_EMAIL:?Set CERTBOT_EMAIL before running init-letsencrypt.sh}"
DEPLOY_DIR="${DEPLOY_DIR:-/opt/idm_crm}"
COMPOSE_FILE="${DEPLOY_DIR}/docker-compose.prod.yml"
HTTPS_CONF="${DEPLOY_DIR}/nginx/default.conf"
BACKUP_CONF="${DEPLOY_DIR}/nginx/default.conf.https.bak"
BOOTSTRAP_CONF="${DEPLOY_DIR}/nginx/bootstrap-http.conf"

cd "$DEPLOY_DIR"

cleanup_on_exit() {
  if [[ -f "$BACKUP_CONF" ]]; then
    echo "Restoring original HTTPS Nginx configuration..."
    mv -f "$BACKUP_CONF" "$HTTPS_CONF"
  fi
}
trap cleanup_on_exit EXIT

echo "Backing up nginx/default.conf and activating HTTP bootstrap config..."
cp "$HTTPS_CONF" "$BACKUP_CONF"
cp "$BOOTSTRAP_CONF" "$HTTPS_CONF"

docker compose -f "$COMPOSE_FILE" up -d --no-deps frontend backend nginx

echo "Requesting Let's Encrypt certificate for $DOMAIN..."
docker compose -f "$COMPOSE_FILE" --profile certbot run --rm certbot \
  certonly --webroot -w /var/www/certbot \
  -d "$DOMAIN" \
  --email "$EMAIL" \
  --agree-tos --no-eff-email --non-interactive

echo "Restoring HTTPS Nginx configuration and reloading..."
mv -f "$BACKUP_CONF" "$HTTPS_CONF"
docker compose -f "$COMPOSE_FILE" exec -T nginx nginx -t
docker compose -f "$COMPOSE_FILE" exec -T nginx nginx -s reload

echo "SSL initialized successfully for https://$DOMAIN"
