#!/usr/bin/env bash
set -euo pipefail

# Fixed, auditable deployment script for IntelEra DM Portal on AWS EC2.
# Usage: ./scripts/deploy.sh <40-char-commit-sha>

if [[ "$#" -ne 1 ]]; then
  echo "ERROR: Exactly one argument (<40-char-commit-sha>) is required." >&2
  exit 1
fi

NEW_SHA="$1"
if ! [[ "$NEW_SHA" =~ ^[0-9a-f]{40}$ ]]; then
  echo "ERROR: Invalid commit SHA. Expected 40-char lowercase hex." >&2
  exit 1
fi

DEPLOY_DIR="${DEPLOY_DIR:-/opt/idm_crm}"
COMPOSE_FILE="${DEPLOY_DIR}/docker-compose.prod.yml"
ENV_FILE="${DEPLOY_DIR}/.env"
STATE_FILE="${DEPLOY_DIR}/.deploy_state"
LOCK_FILE="/var/lock/idm_crm_deploy.lock"
DOMAIN="${DOMAIN:-crm.inteleraai.com}"
NGINX_BASE_URL="${NGINX_BASE_URL:-https://127.0.0.1}"

cd "$DEPLOY_DIR"

# 1. Acquire non-blocking deployment lock
exec 9>"$LOCK_FILE"
if ! flock -n 9; then
  echo "ERROR: Another deployment is already running." >&2
  exit 1
fi
trap 'flock -u 9 || true' EXIT

# Update IMAGE_TAG in the single authoritative .env without altering other variables
set_env_image_tag() {
  local target_sha="$1"
  if [[ ! -f "$ENV_FILE" ]]; then
    echo "IMAGE_TAG=${target_sha}" > "$ENV_FILE"
    return
  fi
  python3 - "$ENV_FILE" "$target_sha" <<'PYEOF'
import sys
from pathlib import Path

env_path = Path(sys.argv[1])
sha = sys.argv[2]
lines = env_path.read_text(encoding="utf-8").splitlines()
updated = False
out = []
for line in lines:
    if line.startswith("IMAGE_TAG="):
        out.append(f"IMAGE_TAG={sha}")
        updated = True
    else:
        out.append(line)
if not updated:
    out.append(f"IMAGE_TAG={sha}")
env_path.write_text("\n".join(out) + "\n", encoding="utf-8")
PYEOF
}

verify_container_health() {
  local service_name="$1"
  local cid
  cid=$(docker compose -f "$COMPOSE_FILE" ps -q "$service_name" || true)
  if [[ -z "$cid" ]]; then
    return 1
  fi
  local status
  status=$(docker inspect --format='{{if .State.Health}}{{.State.Health.Status}}{{else}}{{.State.Status}}{{end}}' "$cid" 2>/dev/null || true)
  [[ "$status" == "healthy" || "$status" == "running" ]]
}

verify_deployment_health() {
  # 1. Nginx container must be running
  local nginx_cid
  nginx_cid=$(docker compose -f "$COMPOSE_FILE" ps --status running -q nginx || true)
  [[ -n "$nginx_cid" ]] || return 1

  # 2. Frontend and backend Docker healthchecks must report healthy
  local fe_cid be_cid fe_health be_health
  fe_cid=$(docker compose -f "$COMPOSE_FILE" ps -q frontend || true)
  be_cid=$(docker compose -f "$COMPOSE_FILE" ps -q backend || true)
  [[ -n "$fe_cid" && -n "$be_cid" ]] || return 1

  fe_health=$(docker inspect --format='{{.State.Health.Status}}' "$fe_cid" 2>/dev/null || true)
  be_health=$(docker inspect --format='{{.State.Health.Status}}' "$be_cid" 2>/dev/null || true)
  [[ "$fe_health" == "healthy" && "$be_health" == "healthy" ]] || return 1

  # 3. Backend /health via Nginx must return 200
  local health_code
  health_code=$(curl -k -s -o /dev/null -w "%{http_code}" --max-time 5 -H "Host: ${DOMAIN}" "${NGINX_BASE_URL}/health" || true)
  [[ "$health_code" == "200" ]] || return 1

  # 4. Frontend / via Nginx must return 200
  local fe_code
  fe_code=$(curl -k -s -o /dev/null -w "%{http_code}" --max-time 5 -H "Host: ${DOMAIN}" "${NGINX_BASE_URL}/" || true)
  [[ "$fe_code" == "200" ]] || return 1

  # 5. API routing through Nginx must reach FastAPI (401 on protected endpoint proves routing)
  local api_code
  api_code=$(curl -k -s -o /dev/null -w "%{http_code}" --max-time 5 -H "Host: ${DOMAIN}" "${NGINX_BASE_URL}/api/admin/clients/dashboard/stats" || true)
  [[ "$api_code" == "401" || "$api_code" == "200" ]] || return 1

  return 0
}

# 2. Record currently deployed SHA (if any)
PREV_SHA=""
if [[ -f "$STATE_FILE" ]]; then
  PREV_SHA=$(grep -E '^CURRENT_SHA=' "$STATE_FILE" | cut -d'=' -f2- || true)
fi

rollback() {
  if [[ -n "$PREV_SHA" && "$PREV_SHA" != "$NEW_SHA" ]]; then
    echo "WARNING: Rolling back to previous SHA: $PREV_SHA" >&2
    set_env_image_tag "$PREV_SHA"
    docker compose -f "$COMPOSE_FILE" up -d --no-deps --remove-orphans frontend backend || true
    echo "Refreshing Nginx after rollback..."
    docker compose -f "$COMPOSE_FILE" up -d --no-deps --force-recreate nginx || true
    cat > "$STATE_FILE" <<EOF
CURRENT_SHA=$PREV_SHA
PREVIOUS_SHA=$NEW_SHA
LAST_STATUS=rolled_back
UPDATED_AT=$(date -u +%Y-%m-%dT%H:%M:%SZ)
EOF
  fi
}

# 3. Pull exact frontend and backend images for NEW_SHA
echo "Pulling images for commit $NEW_SHA..."
set_env_image_tag "$NEW_SHA"
docker compose -f "$COMPOSE_FILE" config -q
docker compose -f "$COMPOSE_FILE" pull frontend backend

# 4. Update application containers (NEVER run down -v or delete volumes)
echo "Updating frontend and backend containers..."
docker compose -f "$COMPOSE_FILE" up -d --no-deps --remove-orphans frontend backend

# Refresh Nginx so it resolves the replacement containers' current IP addresses.
echo "Refreshing Nginx upstream connections..."
docker compose -f "$COMPOSE_FILE" up -d --no-deps --force-recreate nginx

# 5. Wait for all health checks (Docker health + Nginx routing checks)
echo "Waiting for full stack health verification..."
HEALTHY=0
for attempt in $(seq 1 24); do
  if verify_deployment_health; then
    HEALTHY=1
    break
  fi
  sleep 5
done

if [[ "$HEALTHY" -ne 1 ]]; then
  echo "ERROR: Health verification failed after deployment of $NEW_SHA." >&2
  rollback
  exit 1
fi

# 6. Record deployment status and commit SHA
cat > "$STATE_FILE" <<EOF
CURRENT_SHA=$NEW_SHA
PREVIOUS_SHA=$PREV_SHA
LAST_STATUS=success
UPDATED_AT=$(date -u +%Y-%m-%dT%H:%M:%SZ)
EOF

echo "Deployment succeeded for commit $NEW_SHA."
