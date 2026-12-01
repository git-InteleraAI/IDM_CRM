#!/usr/bin/env bash
set -euo pipefail

# Automated Certbot renewal script executed by idm-certbot-renew.timer.
# Reloads Nginx ONLY when a certificate is actually renewed.

DEPLOY_DIR="${DEPLOY_DIR:-/opt/idm_crm}"
COMPOSE_FILE="${DEPLOY_DIR}/docker-compose.prod.yml"
MARKER_PATH="/var/www/certbot/.nginx_reload_needed"

cd "$DEPLOY_DIR"

docker compose -f "$COMPOSE_FILE" --profile certbot run --rm certbot \
  renew --webroot -w /var/www/certbot --quiet \
  --deploy-hook "touch ${MARKER_PATH}"

if docker compose -f "$COMPOSE_FILE" exec -T nginx test -f "$MARKER_PATH"; then
  echo "Certificate renewed; validating and reloading Nginx..."
  docker compose -f "$COMPOSE_FILE" exec -T nginx nginx -t
  docker compose -f "$COMPOSE_FILE" exec -T nginx nginx -s reload
  docker compose -f "$COMPOSE_FILE" --profile certbot run --rm --entrypoint sh certbot -c "rm -f ${MARKER_PATH}"
  echo "Nginx reloaded successfully."
else
  echo "No certificate renewal needed; Nginx reload skipped."
fi
