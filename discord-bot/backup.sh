#!/usr/bin/env bash
# Consistent SQLite snapshot while the bot keeps running. The snapshot is made
# inside the named volume, then copied to ./backups on the host.
set -euo pipefail
cd "$(dirname "$0")"

if [ -z "$(docker compose ps -q bot 2>/dev/null)" ]; then
  echo "The bot container is not running." >&2
  exit 1
fi

mkdir -p backups
docker compose exec -T bot node scripts/backup.mjs "/app/data/backups"
docker compose cp bot:/app/data/backups/. ./backups/

# Keep two weeks of host copies; the container prunes the volume copies.
find backups -type f -name 'bot-*.sqlite' -mtime +14 -delete
