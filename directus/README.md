# Directus prototype

A local Directus for trying out a self-hosted CMS for the Lucky You site. Nothing here is
deployed; the live site still uses Pages CMS and the files in `src/content`.

- Admin panel: http://localhost:8055/admin
- Logins and passwords: `directus/.env` (gitignored)
- Site reading from Directus: http://localhost:4321/luckyyou-pages/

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

Then restart the Astro dev server, since setup makes a new website key.

## The site

With `CONTENT_SOURCE=directus` in the repo's `.env` (see `.env.example`), `npm run dev` reads
content from Directus instead of `src/content`. The dev server checks Directus's activity log
every two seconds and reloads after any save. Without that setting, the site builds from the
Markdown files as before.

The eye icon on an artist, event or page opens the real page beside the form. Draft artists and
events show there (and at their own address) with a red Draft banner, but stay out of lists and
menus; a real build leaves them out. Pages have no drafts: edits go live when saved.

## Extensions (`directus/extensions`)

- `luckyyou-signin-link`: makes a set-password link for an owner to text to an artist, since
  Directus only emails them. It copies how Directus 12.6 builds reset links, so run
  `test-on-copy.sh` after upgrading Directus.
- `luckyyou-signin-link-button`: the "Get sign-in link" button on a login's page. It also
  trims the login page for owners, starts phones with the side menus closed, and adds the
  home screen icon.
- `luckyyou-guard`: stops artists commenting or adding photos to someone else's gallery,
  checks social account links, and opens a new artist's login on their profile.
- `luckyyou-shrink-photos`: shrinks uploaded photos to 2,400px on the long side and drops
  their hidden photo details (EXIF).

## License

Directus 12 needs a license for per-item permission rules (artists editing only their own
profile). The Open Innovation Grant key is `LICENSE_KEY` in `directus/.env`.
