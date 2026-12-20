#!/usr/bin/env bash
# Rebuilds Directus from scratch in a throwaway copy on port 8056, runs every check against
# it, then deletes it. Your real local Directus (port 8055) isn't touched.
# Run from the repo root: bash directus/test-on-copy.sh   (add --keep to leave the copy running)
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
WORK="$(mktemp -d "${TMPDIR:-/tmp}/directus-copy.XXXXXX")"
PROJECT="luckyyou-directus-copy"
mkdir -p "$WORK/database" "$WORK/uploads"

# Same logins and license as the real one; a fresh secret is fine for a throwaway copy
grep -v '^WEBSITE_TOKEN=' "$ROOT/directus/.env" > "$WORK/.env"

cat > "$WORK/docker-compose.yml" <<EOF
services:
  directus:
    image: directus/directus:12.6.1
    ports:
      - "127.0.0.1:8056:8055"
    volumes:
      - $WORK/database:/directus/database
      - $WORK/uploads:/directus/uploads
      - $ROOT/directus/extensions:/directus/extensions
    env_file: $WORK/.env
    environment:
      DB_CLIENT: sqlite3
      DB_FILENAME: /directus/database/data.db
      PUBLIC_URL: http://localhost:8056
      AI_ENABLED: "false"
EOF

cleanup() {
  if [[ "${1:-}" != "--keep" ]]; then
    docker compose -p "$PROJECT" -f "$WORK/docker-compose.yml" down -v >/dev/null 2>&1 || true
    rm -rf "$WORK"
  else
    echo "Copy left running at http://localhost:8056 (files in $WORK)"
  fi
}
trap 'cleanup "${1:-}"' EXIT

docker compose -p "$PROJECT" -f "$WORK/docker-compose.yml" up -d >/dev/null
until curl -s localhost:8056/server/ping | grep -q pong; do sleep 2; done
sleep 2

export DIRECTUS_API=http://localhost:8056 DIRECTUS_ENV_FILE="$WORK/.env"
node "$ROOT/directus/setup.mjs" | tail -3
node "$ROOT/directus/verify.mjs"
