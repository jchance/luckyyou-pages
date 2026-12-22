// @ts-check
import { defineConfig, fontProviders } from 'astro/config';
import { loadEnv } from 'vite';
import sitemap from '@astrojs/sitemap';

const env = loadEnv(process.env.NODE_ENV ?? 'development', process.cwd(), '');

// The dev server checks Directus's activity log every two seconds and reloads content after any
// save, so http://localhost:4321 shows changes without a restart. Polling keeps the dev server
// on localhost: Directus runs in Docker and can't reach it otherwise.
/** @type {import('astro').AstroIntegration} */
const directusRefresh = {
  name: 'directus-refresh',
  hooks: {
    'astro:server:setup': ({ server, refreshContent, logger }) => {
      // Directus's preview pane links pages by name; home lives at the site root
      server.middlewares.use((req, res, next) => {
        const m = req.url?.match(/^\/_preview\/pages\/([a-z0-9-]+)/);
        if (!m) return next();
        res.statusCode = 302;
        res.setHeader('Location', m[1] === 'home' ? '/' : `/${m[1]}/`);
        res.end();
      });
      if (!refreshContent) return;
      const base = (env.DIRECTUS_URL || 'http://localhost:8055').replace(/\/$/, '');
      const watched = 'artists,artists_files,events,pages,pages_files,pages_life_files,shop_info,directus_files';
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

// Served by Cloudflare Workers (see wrangler.jsonc) from the domain root.
export default defineConfig({
  site: 'https://luckyyoutattooemporium.com',
  integrations: [directusRefresh, sitemap()],
  // Served from the site itself. The files come from the @fontsource packages.
  fonts: [
    {
      provider: fontProviders.local(),
      name: 'Rye',
      cssVariable: '--font-rye',
      fallbacks: ['Georgia', 'serif'],
      options: { variants: [{ weight: 400, style: 'normal', src: ['@fontsource/rye/files/rye-latin-400-normal.woff2'] }] },
    },
    {
      provider: fontProviders.local(),
      name: 'Manrope',
      cssVariable: '--font-manrope',
      fallbacks: ['system-ui', 'sans-serif'],
      options: { variants: [{ weight: '200 800', style: 'normal', src: ['@fontsource-variable/manrope/files/manrope-latin-wght-normal.woff2'] }] },
    },
  ],
});
