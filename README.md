# luckyyou-pages

The Lucky You Tattoo Emporium site, built with [Astro](https://astro.build). Its content is edited in [Directus](https://directus.io) at https://cms.luckyyoutattooemporium.com, and it runs on Cloudflare Workers.

- Live site: https://luckyyoutattooemporium.com
- All content (text and photos) comes from Directus when the site builds. `directus/` has the Directus setup, its extensions and the server deploy plan.
- Every push to `main` builds and deploys through Cloudflare Workers Builds, using `wrangler.jsonc`. A save in Directus starts a new build about two minutes later, and a nightly build runs at 05:15 UTC.

## Local development

Needs Node 24 (see `.nvmrc`).

```bash
nvm use
npm install
npm run dev
```

The dev server reads from the local Directus in `directus/`, so start that first and copy `.env.example` to `.env` (see `directus/README.md`). Then open http://localhost:4321/.
