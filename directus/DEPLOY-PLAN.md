# Directus on the Ping Stack Social server

Lucky You's Directus runs on the Hetzner server that already runs Ping Stack Social. It's reached through a Cloudflare Tunnel at `cms.luckyyoutattooemporium.com`. The Astro site is on Cloudflare Workers.

Set up December 16, 2026. Ping Stack Social's Caddy, compose file, repo and deploys weren't changed.

## How it fits together

- **The site:** Cloudflare Workers static assets, Worker `luckyyou-site`. The preview copy is at https://luckyyou-site.lucky-you-tattoo.workers.dev. Workers Builds builds and deploys `main` on every push, with `CF_BEACON_TOKEN` set for Web Analytics. GitHub Pages is turned off.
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
  .env             KEY, SECRET, admin login, LICENSE_KEY, TUNNEL_TOKEN, DEPLOY_HOOK_URL (mode 600)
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
| `DEPLOY_HOOK_URL` | none (no rebuilds) | the `directus-save` deploy hook |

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

## Images and rebuilds

A real build saves every image it uses from Directus into `public/images/cms/<file id>-<version>/` (`src/lib/directus.ts`), and the site makes its usual smaller WebP copies from those. Cloudflare serves them all, so visitors never reach the server, and the site keeps its photos when the server is down. The version changes when a photo is replaced, so browsers can keep each address for a year (`public/_headers`). The dev server still links straight to Directus, so previews show new photos at once.

The `luckyyou-rebuild` extension calls the Workers Builds deploy hook (`DEPLOY_HOOK_URL`) once nothing has changed for two minutes, so five quick edits start one build. Edits to a draft artist or event don't start a build. Publishing, unpublishing, deleting, page and shop info edits, and replacing a photo do. The "Website rebuild started" line in the Directus log shows each one, and the build shows in Cloudflare as started by the `directus-save` hook.

A second hook, `nightly-rebuild`, is called by `.github/workflows/nightly-rebuild.yml` at 05:15 UTC so ended events move to Past events.

The admin's photo previews come from `cms.luckyyoutattooemporium.com/assets/`. Each request would otherwise travel from Cloudflare's US edge to the server in Finland (about 0.5 seconds), so a Cloudflare cache rule on the zone caches `/assets/*` on that host, following Directus's own `public, max-age=30 days` header. A cached preview loads in about 0.1 seconds. A replaced photo keeps its id, so builds add the file's change time to the address (`?v=`, in `src/lib/directus.ts`), as the admin's previews do. Without it, a build could get the old photo from the cache for up to 30 days. This is safe because every file in the library can be read without signing in. If private files are ever added, remove the rule first. Everything else on that host (the admin, saves, sign-in) isn't cached.

## Shop page photos

The shop page has two photo lists: the usual `gallery` ("Inside the shop") and `life_gallery` ("Shop life", in the `pages_life_files` table). `directus/add-shop-life.mjs` adds the second list to a Directus that doesn't have it yet, and is safe to run again.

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

Done on December 20, 2026: the nameservers moved to Cloudflare, the root domain and `www` point at the Worker (`www` redirects to the root), Web Analytics counts the domain, the site builds only from this Directus, and the preview links open the live site (drafts don't show there, since the live site only has published items). Workers Builds has `DIRECTUS_URL` and `DIRECTUS_TOKEN` (the `WEBSITE_TOKEN`).

1. **Owner logins:** add the owners' emails and text them sign-in links. Owners add the artists.
2. **Move the domain to Cloudflare Registrar**, then turn DNSSEC back on in Cloudflare. Cancel the Wix site plan once the transfer is done.
3. **The three test events** are drafts here. Delete them once they're no longer needed for testing.

## Noticed while looking

- The `deploy` user can run any command with sudo and no password. Ping Stack Social's deploy only needs Docker, which `deploy` already has through the `docker` group.
- 3 GB of old Ping Stack Social images could be freed with `docker image prune -a`, keeping the running one.
- Hetzner's backups are the only copy outside the server, and they're in the same Hetzner account. The restic setup in Ping Stack Social's scripts would cover Directus too, for a copy outside Hetzner.
