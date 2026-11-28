import type { Loader, LoaderContext } from 'astro/loaders';
import { loadEnv } from 'vite';

// Reading content from the local Directus prototype instead of src/content.
// Turn it on with CONTENT_SOURCE=directus in .env (see .env.example). The rest of the site
// doesn't change: each loader hands Astro the same shape the Markdown files have, so the
// schemas in content.config.ts still check everything.

const env = loadEnv(process.env.NODE_ENV ?? 'development', process.cwd(), '');
export const DIRECTUS_URL = (env.DIRECTUS_URL || 'http://localhost:8055').replace(/\/$/, '');
const TOKEN = env.DIRECTUS_TOKEN;
export const fromDirectus = env.CONTENT_SOURCE === 'directus';

async function get<T>(path: string): Promise<T> {
  const res = await fetch(DIRECTUS_URL + path, { headers: TOKEN ? { Authorization: `Bearer ${TOKEN}` } : {} });
  if (!res.ok) throw new Error(`Directus ${path} -> ${res.status} ${await res.text()}`);
  return ((await res.json()) as { data: T }).data;
}

type DFile = { id: string; filename_download: string } | null;
type Gallery = { sort: number | null; directus_files_id: DFile }[] | null;

/** A Directus file as an image URL the site can use. */
const asset = (f: DFile) => (f ? `${DIRECTUS_URL}/assets/${f.id}/${encodeURIComponent(f.filename_download)}` : undefined);
const gallery = (rows: Gallery) =>
  (rows ?? [])
    .slice()
    .sort((a, b) => (a.sort ?? 0) - (b.sort ?? 0))
    .map((r) => asset(r.directus_files_id))
    .filter(Boolean) as string[];

const FILE = (f: string) => [`${f}.id`, `${f}.filename_download`];
const GALLERY = ['gallery.sort', 'gallery.directus_files_id.id', 'gallery.directus_files_id.filename_download'];
const query = (fields: string[], extra = '') => `?fields=${fields.join(',')}&limit=-1${extra}`;
// A real build only gets Published artists and events. The dev server gets drafts too, marked
// as drafts, so they can be previewed at their own address (they stay out of lists and menus).
const published = import.meta.env.DEV ? '' : '&filter[status][_eq]=published';
const draft = (status: unknown) => status !== 'published';

type Entry = { id: string; data: Record<string, unknown>; body?: string | null };

async function save(ctx: LoaderContext, entries: Entry[]) {
  ctx.store.clear();
  for (const { id, data, body } of entries) {
    const parsed = await ctx.parseData({ id, data });
    ctx.store.set({
      id,
      data: parsed,
      body: body ?? undefined,
      digest: ctx.generateDigest({ data, body: body ?? '' }),
      rendered: body ? await ctx.renderMarkdown(body) : undefined,
    });
  }
  ctx.logger.info(`Loaded ${entries.length} from Directus`);
}

const loaders: Record<string, () => Promise<Entry[]>> = {
  async settings() {
    const s = await get<Record<string, unknown>>(`/items/shop_info${query(['*'])}`);
    // The header lettering is part of the site's design, not something editors change.
    return [{ id: 'site', data: { ...s, logo: '/images/site/wordmark-header.svg' } }];
  },

  async pages() {
    // Pages have no Draft status: the menu and links always need them, so edits go live on save
    const rows = await get<Record<string, any>[]>(`/items/pages${query(['*', ...FILE('image'), ...GALLERY])}`);
    return rows.map(({ slug, body, image, gallery: g, ...p }) => ({
      id: slug,
      body,
      data: { ...p, image: asset(image), gallery: gallery(g) },
    }));
  },

  async artists() {
    const rows = await get<Record<string, any>[]>(
      `/items/artists${query(['*', ...FILE('photo'), ...FILE('portrait'), ...GALLERY], `${published}&sort=sort`)}`,
    );
    return rows.map(({ slug, bio, photo, portrait, gallery: g, sort, ...a }) => ({
      id: slug,
      body: bio,
      data: { ...a, order: sort, photo: asset(photo), portrait: asset(portrait), gallery: gallery(g), draft: draft(a.status) },
    }));
  },

  async events() {
    const rows = await get<Record<string, any>[]>(`/items/events${query(['*', ...FILE('image')], published)}`);
    return rows.map(({ slug, body, image, ...e }) => ({ id: slug, body, data: { ...e, image: asset(image), draft: draft(e.status) } }));
  },
};

/** A content loader for one collection. All share the name "directus", so they refresh together. */
export function directusLoader(collection: keyof typeof loaders): Loader {
  return {
    name: 'directus',
    load: async (ctx) => save(ctx, await loaders[collection]()),
  };
}

// ---------- images ----------

const sizeCache = new Map<string, Promise<{ width: number; height: number }>>();

export const isDirectusAsset = (src: string) => src.startsWith(`${DIRECTUS_URL}/assets/`);

/** Pixel size of a Directus image, from the file's details in Directus (cached). */
export function directusImageSize(src: string) {
  const id = new URL(src).pathname.split('/')[2];
  if (!sizeCache.has(id)) {
    sizeCache.set(
      id,
      get<{ width: number | null; height: number | null }>(`/files/${id}?fields=width,height`).then((f) => ({
        width: f.width ?? 0,
        height: f.height ?? 0,
      })),
    );
  }
  return sizeCache.get(id)!;
}

/** A smaller WebP copy, resized by Directus. */
export const directusThumb = (src: string, width: number) => `${src}?width=${width}&format=webp&quality=72`;
