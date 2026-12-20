#!/usr/bin/env bash
# Deploy Lucky You's Directus to the Ping Stack Social server.
# Run from the repo root: bash directus/deploy.sh
# First run also needs directus/.env.production (copied to the server's .env).
set -euo pipefail

HOST=${DIRECTUS_HOST:-deploy@95.216.160.248}
DIR=/opt/directus-luckyyou
HERE=$(cd "$(dirname "$0")" && pwd)

ssh "$HOST" "sudo install -d -o deploy -g deploy $DIR && mkdir -p $DIR/database $DIR/uploads $DIR/extensions $DIR/backups"

if ! ssh "$HOST" "test -f $DIR/.env"; then
  [ -f "$HERE/.env.production" ] || { echo "No .env on the server and no directus/.env.production here." >&2; exit 1; }
  # Only the settings the server needs (setup.mjs reads the rest locally)
  grep -E '^(KEY|SECRET|ADMIN_EMAIL|ADMIN_PASSWORD|LICENSE_KEY|TUNNEL_TOKEN|DEPLOY_HOOK_URL)=' "$HERE/.env.production" |
    ssh "$HOST" "umask 077 && cat > $DIR/.env"
  echo "Copied .env to the server."
fi

rsync -a "$HERE/compose.production.yaml" "$HOST:$DIR/compose.yaml"
rsync -a --delete "$HERE/extensions/" "$HOST:$DIR/extensions/"
rsync -a "$HERE/backup-db.sh" "$HOST:$DIR/backup-db.sh"

ssh "$HOST" bash -s <<REMOTE
set -euo pipefail
cd $DIR
# Copy the database before changing anything
if [ -f database/data.db ]; then
  sqlite3 database/data.db ".backup backups/predeploy-\$(date +%Y%m%d-%H%M%S).db"
  ls -1t backups/predeploy-*.db | tail -n +6 | xargs -r rm --
fi
# Nightly clean copy of the database for Hetzner's server backups to catch
( crontab -l 2>/dev/null | grep -v 'directus-luckyyou/backup-db.sh' || true; echo "20 3 * * * $DIR/backup-db.sh" ) | crontab -
chmod +x backup-db.sh
docker compose pull -q
docker compose up -d --remove-orphans
for i in \$(seq 1 60); do
  [ "\$(docker inspect -f '{{.State.Health.Status}}' directus-luckyyou-directus-1)" = healthy ] && break
  sleep 3
done
docker compose ps
REMOTE
