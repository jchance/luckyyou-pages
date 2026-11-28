# luckyyou-pages

A test rebuild of the Lucky You Tattoo Emporium site with [Astro](https://astro.build) and [Pages CMS](https://pagescms.org), deployed to GitHub Pages.

- Live site: https://jchance.github.io/luckyyou-pages/
- Content lives in `src/content/` and images in `public/images/`. Pages CMS (`.pages.yml`) can edit only those folders.
- Every push to `main` builds and deploys with `.github/workflows/deploy.yml`.

## Local development

Needs Node 24 (see `.nvmrc`).

```bash
nvm use
npm install
npm run dev
```

Then open http://localhost:4321/luckyyou-pages/.
