// @ts-check
import { defineConfig } from 'astro/config';

// Two deploy targets:
// - Cloudflare Workers: build with SITE_URL=https://luckyyoutattooemporium.com,
//   served from the domain root.
// - GitHub Pages (the default, no SITE_URL): https://jchance.github.io/luckyyou-pages/.
const siteUrl = process.env.SITE_URL;

export default defineConfig(
  siteUrl
    ? { site: siteUrl }
    : { site: 'https://jchance.github.io', base: '/luckyyou-pages' },
);
