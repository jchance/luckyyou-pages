// @ts-check
import { defineConfig } from 'astro/config';
import { loadEnv } from 'vite';

const env = loadEnv(process.env.NODE_ENV ?? 'development', process.cwd(), '');

// When the dev server reads from the local Directus prototype (CONTENT_SOURCE=directus in
// .env), it checks Directus's activity log every two seconds and reloads content after any
// save, so http://localhost:4321 shows changes without a restart. Polling keeps the dev server
// on localhost: Directus runs in Docker and can't reach it otherwise.
/** @type {import('astro').AstroIntegration} */
const directusRefresh = {
  name: 'directus-refresh',
  hooks: {
    'astro:server:setup': ({ refreshContent, logger }) => {
      if (env.CONTENT_SOURCE !== 'directus' || !refreshContent) return;
      const base = (env.DIRECTUS_URL || 'http://localhost:8055').replace(/\/$/, '');
      const watched = 'artists,artists_files,events,pages,pages_files,shop_info,directus_files';
      const url = `${base}/activity?fields=id&sort=-id&limit=1&filter[collection][_in]=${watched}`;
      /** @type {number | undefined} */
      let last;
      let busy = false;
      const timer = setInterval(async () => {
        if (busy) return;
        busy = true;
        try {
          const res = await fetch(url, { headers: { Authorization: `Bearer ${env.DIRECTUS_TOKEN}` } });
          const id = res.ok ? (await res.json()).data?.[0]?.id ?? 0 : last;
          if (last !== undefined && id !== last) {
            await refreshContent({ loaders: ['directus'] });
            logger.info('Content changed in Directus; reloaded');
          }
          last = id;
        } catch {
          // Directus isn't running; try again next time
        } finally {
          busy = false;
        }
      }, 2000);
      timer.unref();
    },
  },
};

// Served from GitHub Pages at https://jchance.github.io/luckyyou-pages/.
// If this moves to its own domain, set `site` to that domain and remove `base`.
export default defineConfig({
  site: 'https://jchance.github.io',
  base: '/luckyyou-pages',
  integrations: [directusRefresh],
});
