# luckyyou-pages

The Lucky You Tattoo Emporium site, built with [Astro](https://astro.build) and edited with [Pages CMS](https://pagescms.org). It runs on Cloudflare Workers.

- Preview: https://luckyyou-site.lucky-you-tattoo.workers.dev (the shop's domain, luckyyoutattooemporium.com, still points at the old Wix site)
- Content lives in `src/content/` and images in `public/images/`. Pages CMS (`.pages.yml`) can edit only those folders.
- Every push to `main` builds and deploys through Cloudflare Workers Builds, using `wrangler.jsonc`.

## Local development

Needs Node 24 (see `.nvmrc`).

```bash
nvm use
npm install
npm run dev
```

Then open http://localhost:4321/.
