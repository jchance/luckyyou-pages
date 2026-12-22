# Directus

The site's CMS. The live one runs at https://cms.luckyyoutattooemporium.com on the Hetzner
server (see `DEPLOY-PLAN.md`). This folder also runs a local copy for development.

- Admin panel: http://localhost:8055/admin
- Logins and passwords: `directus/.env` (gitignored)
- Site reading from Directus: http://localhost:4321/

## Roles

- **Administrator**: everything.
- **Owner** (Sam, Ellie): edit all artists, events, pages and shop info; manage the file
  library; create, edit and suspend Artist logins; make sign-in links and share links; comment.
- **Artist** (Kyleigh, Hailey, Isabella): edit and publish only their own profile; read
  everything else. No comments, no share links.
- **Website**: a read-only key the site uses. Only sees Published items.

## Everyday commands (from the repo root)

Start and stop Directus:

    docker compose -f directus/docker-compose.yml up -d
    docker compose -f directus/docker-compose.yml down

Check everything on a throwaway copy (rebuilds from scratch on port 8056, runs every check,
then deletes the copy; your Directus isn't touched):

    bash directus/test-on-copy.sh

Apply admin settings (checks, preview links, list views, branding) to your Directus. It only
changes settings, never content:

    node directus/admin-settings.mjs

Rebuild from scratch (wipes anything changed by hand in Directus):

    docker compose -f directus/docker-compose.yml down
    rm directus/database/data.db && find directus/uploads -type f -delete
    docker compose -f directus/docker-compose.yml up -d
    node directus/setup.mjs

`setup.mjs` imported the content from the Markdown files the site used before Directus, which
were removed when the site switched over. To rebuild from scratch, check out a commit from before
the switch, or copy the production database instead (see `DEPLOY-PLAN.md`). Then restart the Astro dev server, since setup makes a new website key.

## The site

With the repo's `.env` set up (see `.env.example`), `npm run dev` reads content from the local
Directus. The dev server checks Directus's activity log every two seconds and reloads after
any save.

The eye icon on an artist, event or page opens the real page beside the form. Draft artists and
events show there (and at their own address) with a red Draft banner, but stay out of lists and
menus; a real build leaves them out. Pages have no drafts: edits go live when saved.

## Insights dashboard

**Insights → Website content** shows owners and admins what's on the site, what's waiting in
drafts, upcoming events, recent edits, photos added each week and how many photos each artist
has. Owners can view it but not change it; artists don't see Insights. `add-dashboard.mjs`
builds it (`setup.mjs` runs it too). Run it again after adding or removing an artist, so the
per-artist photo counts match:

    node directus/add-dashboard.mjs

For the server, add `DIRECTUS_API=https://cms.luckyyoutattooemporium.com
DIRECTUS_ENV_FILE=directus/.env.production`.

## Scripts and two-factor sign-in

The admin login on the server uses two-factor sign-in, so scripts can't sign in with its
password. They use the **Scripts** login instead: an admin login with no password, only a key,
saved as `ADMIN_TOKEN` in `directus/.env.production`. `add-dashboard.mjs`, `add-shop-life.mjs`, `add-book-warning.mjs`
and `admin-settings.mjs` use `ADMIN_TOKEN` when it's set, and the email and password otherwise
(as on the local copy). To cut the scripts off, suspend the Scripts login in **User Directory**.
To replace the key, generate a new token on that login and update `ADMIN_TOKEN`.

## Extensions (`directus/extensions`)

- `luckyyou-signin-link`: makes a set-password link for an owner to text to an artist, since
  Directus only emails them. It copies how Directus 12.6 builds reset links, so run
  `test-on-copy.sh` after upgrading Directus.
- `luckyyou-signin-link-button`: the "Get sign-in link" button on a login's page. It also
  trims the login page for owners, starts phones with the side menus closed, adds the
  home screen icon, and shows gallery photos at 160px (96px on phones) from Directus's 300px
  thumbnails, so they're big enough to tell apart. It also keeps the "Recent edits" dashboard
  panel's collection names on one line.
- `luckyyou-guard`: stops artists commenting or adding photos to someone else's gallery,
  checks social account links, and opens a new artist's login on their profile.
- `luckyyou-shrink-photos`: shrinks uploaded photos to 2,400px on the long side and drops
  their hidden photo details (EXIF).

## License

Directus 12 needs a license for per-item permission rules (artists editing only their own
profile). The Open Innovation Grant key is `LICENSE_KEY` in `directus/.env`.
