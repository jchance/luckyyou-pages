#!/usr/bin/env bash
# Nightly: a clean copy of Lucky You's Directus database, keeping 7.
# Installed in the deploy user's crontab by deploy.sh.
set -euo pipefail
cd /opt/directus-luckyyou
sqlite3 database/data.db ".backup backups/data-$(date +%F).db"
ls -1t backups/data-*.db | tail -n +8 | xargs -r rm --
