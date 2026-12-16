# Directus on the Ping Stack Social server

Lucky You's Directus runs on the Hetzner server that already runs Ping Stack Social. It's reached through a Cloudflare Tunnel at `cms.luckyyoutattooemporium.com`. The Astro site is on Cloudflare Workers.

Set up December 16, 2026. Ping Stack Social's Caddy, compose file, repo and deploys weren't changed.

## How it fits together

- **The site:** Cloudflare Workers static assets, Worker `luckyyou-site`. The preview copy is at https://luckyyou-site.lucky-you-tattoo.workers.dev. It builds with `SITE_URL=https://luckyyoutattooemporium.com` (see `astro.config.mjs`). Without `SITE_URL`, the build is still the GitHub Pages one.
- **Directus:** `/opt/directus-luckyyou` on the server, its own compose project (`directus-luckyyou`) with two containers.
  - `directus`: `directus/directus:12.6.1`, SQLite, 768 MB memory cap. Its only published port is `127.0.0.1:8056`, on the server's loopback, for SSH port forwards.
  - `cloudflared`: `cloudflare/cloudflared:2026.12.1`, 128 MB cap. It makes outbound connections to Cloudflare and needs no open ports.
- **The tunnel:** `luckyyou-directus`, managed in Cloudflare (its routes live there, not in a file on the server). It sends `cms.luckyyoutattooemporium.com` to `http://directus:8055` and answers 404 for any other name. A proxied CNAME, `cms`, points at it.
- **Logs:** 10 MB × 3 per container, the same as Ping Stack Social.

The `cms` address starts working once the domain's nameservers move from Wix to Cloudflare. That switch doesn't touch the Wix site, since `@` and `www` still point at Wix until cutover.

## What's on the server

Checked December 16, 2026: 2 vCPUs, 3.7 GB of memory, 2 GB swap, 38 GB disk (28% full), Ubuntu 24.04.4, Docker 29.10. Ping Stack Social's app uses about 690 MB and Directus about 190 MB at rest. There's room for two or three more sites like this one. Past that, resizing the server to 8 GB takes a reboot of a minute or two, which restarts Ping Stack Social too.

```
/opt/directus-luckyyou/
  compose.yaml     copy of directus/compose.production.yaml
  .env             KEY, SECRET, admin login, LICENSE_KEY, TUNNEL_TOKEN (mode 600)
  database/        data.db
  uploads/         photos
  extensions/      copy of directus/extensions
  backups/         nightly and pre-deploy copies of data.db
  backup-db.sh     the nightly copy
```

Everything belongs to `deploy` (uid 1000, the same uid Directus runs as), so the files stay readable without sudo.

## Settings that differ from the local copy

| Setting | Local | Server |
| --- | --- | --- |
| `PUBLIC_URL` | `http://localhost:8055` | `https://cms.luckyyoutattooemporium.com` |
| Preview pane `FRAME_SRC` | `http://localhost:4321` | the shop's domain and the workers.dev copy |
| `RATE_LIMITER_ENABLED` | off | on |
| `AUTH_LOGIN_ATTEMPTS` | 25 (default) | 10 |
| `FILES_MAX_UPLOAD_SIZE` | none | `50mb` |
| Preview links (`SITE_URL` in `admin-settings.mjs`) | local site | the workers.dev copy, for now |

Visitors' addresses reach Directus in the tunnel's `X-Forwarded-For` header, which Directus trusts by default, so the rate limit counts each visitor separately. The container's health check uses `/server/ping`, because `/server/health` needs an admin login in 12.6.

## Deploying

From the repo root:

```bash
bash directus/deploy.sh
```

It copies the compose file, extensions and backup script to the server, copies the database, pulls the pinned images, restarts, and waits for Directus to report healthy. On the first run it also copies `directus/.env.production` to the server's `.env`. That file isn't committed. It holds the admin login and the tunnel token, so keep it in the password manager too.

To open the admin panel or run a script against the server before the `cms` address works:

```bash
ssh -N -L 8057:127.0.0.1:8056 deploy@95.216.160.248
```

Then use http://localhost:8057. `setup.mjs` and `admin-settings.mjs` take `DIRECTUS_API=http://localhost:8057` and `DIRECTUS_ENV_FILE=directus/.env.production`.

## Content and logins

`setup.mjs` loaded the schema, roles, settings and the content from `src/content` on December 16, 2026: five artists, three events, five pages, the shop info and 275 photos. It matches the live site.

The admin login and the site's read-only login work. The five artist and owner logins exist with no email or password, so nobody can sign in with them yet. To give an owner access, the admin adds their email and texts them a sign-in link.

## Backups

- **Hetzner's server backups** copy the whole disk once a day and keep 7. Restoring one rolls back the whole server, Ping Stack Social included. To get back only Lucky You's data, create a new server from the backup, copy `/opt/directus-luckyyou` over, then delete the new server.
- **A clean database copy every night** at 03:20 server time, from the `deploy` user's crontab, keeping 7. Hetzner's backup catches a running SQLite file, which can come back damaged, so this copy is the one to restore from.
- **Before every deploy**, `deploy.sh` copies the database and keeps the last 5.

## Cost

Cloudflare stays at $0. Workers static assets, Web Analytics, DNS and the tunnel are all on the free plan. R2 storage (it needs a card on file) or moving the domain registration from Wix to Cloudflare would start a Cloudflare bill. The server is already paid for through Ping Stack Social.

## Upgrading Directus

1. Change the version in `docker-compose.yml` and run `bash directus/test-on-copy.sh`. It checks the sign-in link extension and the trimmed login page, which both depend on how Directus works inside.
2. Change the version in `compose.production.yaml` and run `bash directus/deploy.sh`.

## Still to do

1. **Turn off DNSSEC at Wix, wait about a day, then move the nameservers** to `gloria.ns.cloudflare.com` and `jaziel.ns.cloudflare.com`. After that, check `cms.luckyyoutattooemporium.com`.
2. **Connect GitHub to Workers Builds** in the Cloudflare dashboard, with `SITE_URL` as a build variable. The first deploy went up from a laptop.
3. **Download images at build time.** Today the Directus version of the site links straight to Directus for every photo, so every visitor would hit the server, and the site would lose its photos whenever the server is down.
4. **Rebuild on save.** A Directus hook calls the Workers Builds deploy hook two minutes after the last published change, so five edits start one build. The nightly rebuild that moves past events also needs a new home, since GitHub Actions runs it today.
5. **Point the site's build at Directus** (`CONTENT_SOURCE=directus`, `DIRECTUS_URL`, `DIRECTUS_TOKEN`) and check a build.
6. **Owner logins:** add the owners' emails and text them sign-in links. Owners add the artists.
7. **Cutover:** point `@` and `www` at the Worker, set the preview links to the shop's domain, stop editing in Pages CMS, and retire it.

## Noticed while looking

- The `deploy` user can run any command with sudo and no password. Ping Stack Social's deploy only needs Docker, which `deploy` already has through the `docker` group.
- 3 GB of old Ping Stack Social images could be freed with `docker image prune -a`, keeping the running one.
- Hetzner's backups are the only copy outside the server, and they're in the same Hetzner account. The restic setup in Ping Stack Social's scripts would cover Directus too, for a copy outside Hetzner.
