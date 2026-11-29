# Plan: Directus on the Ping Stack Social server

A plan only. Nothing here has been built or changed on the server.

The Astro site builds on Cloudflare from GitHub. Directus runs on the Hetzner server that already runs Ping Stack Social, at its own address (`cms.<shop domain>`, to be picked).

## What's on the server now

Checked read-only on November 29, 2026.

- **Server:** Hetzner cloud server `pingstack-social`, 95.216.160.248, Helsinki (hel1-dc2). 2 vCPUs (Intel Skylake), 3.7 GB of memory, 2 GB swap file, 38 GB disk.
- **System:** Ubuntu 24.04.4, Docker 29.10, Compose 5.8. Unattended upgrades are on. The firewall (ufw) allows only 22, 80 and 443.
- **Running:** two containers from `/opt/pingstack-social`, owned by the `deploy` user.
  - `pingstack-social-app-1` (social.atomicvan.com) uses about 580 MB.
  - `pingstack-social-caddy-1` uses about 15 MB. It owns ports 80 and 443 and gets the HTTPS certificate.
- **Headroom:** about 0.74 GB in use on average over the day (sysstat), 2.6 GB available. Load average is 0.00. Disk is 28% full.
- **Data:** the app's volume is 57 MB. Pre-deploy backups in `/opt/pingstack-social/backups` take 128 MB. Old images take 3 GB that `docker image prune` could free.
- **Backups:** Hetzner's paid server backups. The restic off-site backup in Ping Stack Social's deployment folder was never set up (no `backup.env`, no timer).

Directus idles at 300–500 MB, so Lucky You fits with room for two or three more sites like it. Past that, rescaling the server to 8 GB in the Hetzner console takes a reboot of a minute or two, which also restarts Ping Stack Social.

## The one change Ping Stack Social needs

Caddy belongs to Ping Stack Social's compose project, and its deploy workflow copies its own `Caddyfile` to the server on every deploy. A Lucky You block added by hand on the server would be wiped by the next Ping Stack Social deploy.

So Ping Stack Social's repo gets one small change, reviewed and deployed the usual way:

1. `Caddyfile` ends with `import /etc/caddy/sites/*.caddy`.
2. `compose.production.yaml` mounts `/opt/caddy-sites` read-only at `/etc/caddy/sites`, and puts Caddy on a second Docker network, `edge`, marked external.
3. `bootstrap.sh` creates `/opt/caddy-sites` and the `edge` network, so a rebuilt server still works.

After that, each Directus is its own compose project. It joins `edge` and drops one small file into `/opt/caddy-sites`. Deploying or breaking a Directus never touches Ping Stack Social's files.

The risk: Caddy refuses to start if an imported file has a mistake, and that would take Ping Stack Social's HTTPS down too. The Directus deploy script guards against it by running `caddy validate` before `caddy reload`. A reload with a bad file keeps the old config running.

## Lucky You's Directus on the server

Folder `/opt/directus-luckyyou`, owned by `deploy`:

- `compose.yaml`: `directus/directus:12.6.1` pinned, the same version tested here. No ports published. It joins the `edge` network. Memory limit 768 MB, so a runaway Directus can't starve Ping Stack Social. Log rotation matches Ping Stack Social's (10 MB × 3).
- `database/`, `uploads/`, `extensions/`: bind mounts. The image runs as uid 1000, which is `deploy`, so the files stay readable without sudo.
- `.env` (mode 600): new `KEY`, `SECRET`, admin login, `LICENSE_KEY`, `WEBSITE_TOKEN`.
- `/opt/caddy-sites/luckyyou.caddy`: `cms.<shop domain> { reverse_proxy directus-luckyyou:8055 }`, a 50 MB upload limit, and the same security headers as Ping Stack Social.

Settings that change from the local copy:

| Setting | Local | Server |
| --- | --- | --- |
| `PUBLIC_URL` | `http://localhost:8055` | `https://cms.<shop domain>` |
| Preview pane `FRAME_SRC` | `http://localhost:4321` | the live site's address |
| `RATE_LIMITER_ENABLED` | off | on |
| `AUTH_LOGIN_ATTEMPTS` | 25 (default) | 10 |
| `FILES_MAX_UPLOAD_SIZE` | none | `50mb` |
| `SITE_URL` in `admin-settings.mjs` | local site | live site |

Sign-in links build from `PUBLIC_URL`, so they work as they are. No email server is needed, since owners text sign-in links.

## Changes in this repo

1. **`directus/deploy.sh`:** runs from the laptop over SSH as `deploy`. It copies `compose.production.yaml`, the Caddy file and `extensions/` with rsync, backs up the database, pulls the pinned image, starts it, waits for `/server/health`, then validates and reloads Caddy.
2. **Images download at build time.** Today the site points straight at Directus for every photo, so every visitor would hit the Hetzner server, and the site would lose its photos whenever the server is down. The loader saves each image into the build, so Cloudflare serves everything and Directus is only needed while building.
3. **Drop the GitHub Pages base path.** Set `site` to the shop's domain and remove `base` from `astro.config.mjs`, plus the `/luckyyou-pages` bits in the dev server's preview redirect.
4. **Rebuild on save.** A small Directus hook calls Cloudflare's deploy hook when published content changes. It waits two minutes after the last save, so an owner editing five things starts one build, not five.
5. **Preview pane on the server.** The Cloudflare site only has published content, so the eye icon shows the live page and drafts show "not found". Draft preview stays a local-only feature for now. A preview route on Cloudflare that reads drafts from Directus could come later.

## Moving the content over

The live site's Markdown in `src/content` is the source of truth, not the local Directus, which holds test edits and the `@example.com` logins.

1. Stop editing in Pages CMS.
2. Run `setup.mjs` against the server. It imports the current Markdown and images, makes the roles, and runs `admin-settings.mjs`. It needs a small change first: a production env file with real owner and artist logins, or none, so it doesn't create the test logins.
3. Text each owner a sign-in link. Owners add the artists and send theirs.
4. Point Cloudflare's build at Directus (`CONTENT_SOURCE=directus`, `DIRECTUS_URL`, `DIRECTUS_TOKEN` as build variables) and check a build.
5. Retire Pages CMS.

## Backups

Hetzner's server backups copy the whole disk once a day and keep the last 7, so Directus is covered with no extra setup. Two things to know:

- They copy a running server. A SQLite file caught mid-write can come back damaged. A nightly cron job runs `sqlite3 data.db ".backup backups/data-<date>.db"` and keeps 7, so each Hetzner backup always holds a clean copy.
- Restoring a Hetzner backup rolls back the whole server, Ping Stack Social included. To get back only Lucky You's data, create a new server from the backup, copy `/opt/directus-luckyyou` over, and delete the new server.

`deploy.sh` also copies the database before each deploy, as Ping Stack Social's does.

## Upgrading Directus

1. Change the version in `docker-compose.yml` locally and run `bash directus/test-on-copy.sh`. The sign-in link extension copies how Directus builds reset links, and the login page trimming depends on Directus's page layout, so both get checked here.
2. Change the version in `compose.production.yaml` and run `directus/deploy.sh`.

## Open decisions

1. **The CMS address.** It needs an A record at 95.216.160.248 on the shop's domain.
2. **Who reviews the Ping Stack Social change.** It's a change to a production app's repo, so it goes through that repo's usual review and deploy.
3. **Hetzner backups as the only off-site copy.** They live in the same Hetzner account as the server. That's fine for a small client site. The restic setup Ping Stack Social already has scripts for would cover Directus too, if you want a copy outside Hetzner.

## Noticed while looking

- The `deploy` user can run any command with sudo and no password. Ping Stack Social's deploy only needs Docker, which `deploy` already has through the `docker` group.
- 3 GB of old Ping Stack Social images could be freed with `docker image prune -a` (keeping the running one).
