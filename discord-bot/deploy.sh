#!/usr/bin/env bash
# Deploy the bot on the host. Pulls the tagged image, recreates the container,
# waits for /health, and rolls back to the previous image if the new one never
# becomes healthy.
#
#   ./deploy.sh                                  # ghcr.io/sbolen/deathsaves-discord-bot:latest
#   BOT_IMAGE=...:sha-abc123 ./deploy.sh         # a pinned image
#   HEALTH_TIMEOUT=180 ./deploy.sh
set -euo pipefail
cd "$(dirname "$0")"

IMAGE="${BOT_IMAGE:-ghcr.io/sbolen/deathsaves-discord-bot:latest}"
export BOT_IMAGE="$IMAGE"
HEALTH_TIMEOUT="${HEALTH_TIMEOUT:-120}"

log() { printf '%s %s\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$*"; }

if [ ! -f .env ]; then
  echo "Missing .env next to deploy.sh. Copy .env.example and fill it in." >&2
  exit 1
fi

if [ -n "$(docker compose ps -q bot 2>/dev/null)" ]; then
  log "backing up the current database"
  ./backup.sh >/dev/null || log "backup skipped (container still starting?)"
fi

PREV_IMAGE_ID="$(docker inspect -f '{{.Image}}' "$(docker compose ps -q bot 2>/dev/null)" 2>/dev/null || true)"

log "pulling $IMAGE"
docker compose pull bot

log "recreating the container"
docker compose up -d --no-deps --force-recreate bot

log "waiting for /health (up to ${HEALTH_TIMEOUT}s)"
deadline=$((SECONDS + HEALTH_TIMEOUT))
while :; do
  status="$(docker inspect -f '{{.State.Health.Status}}' "$(docker compose ps -q bot)" 2>/dev/null || echo unknown)"
  case "$status" in
    healthy)
      break
      ;;
    unhealthy)
      log "container is unhealthy"
      ;;
  esac

  if [ "$SECONDS" -ge "$deadline" ]; then
    log "health check timed out; recent logs:"
    docker compose logs --tail=100 bot || true
    if [ -n "$PREV_IMAGE_ID" ]; then
      log "rolling back to $PREV_IMAGE_ID"
      docker tag "$PREV_IMAGE_ID" "$IMAGE"
      docker compose up -d --no-deps --force-recreate bot
      docker compose logs --tail=40 bot || true
    fi
    exit 1
  fi
  sleep 3
done

log "deployed"
docker compose ps bot
