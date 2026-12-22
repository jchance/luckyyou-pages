import type { Loader, LoaderContext } from 'astro/loaders';
import { mkdir, stat, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { loadEnv } from 'vite';

// Reading the site's content from Directus. DIRECTUS_URL and DIRECTUS_TOKEN come from .env
// locally (see .env.example) and from the Workers Builds variables for the live site.
// The schemas in content.config.ts check everything each loader returns.

const env = loadEnv(process.env.NODE_ENV ?? 'development', process.cwd(), '');
export const DIRECTUS_URL = (env.DIRECTUS_URL || 'http://localhost:8055').replace(/\/$/, '');
const TOKEN = env.DIRECTUS_TOKEN;

const auth: Record<string, string> = TOKEN ? { Authorization: `Bearer ${TOKEN}` } : {};
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** fetch, but wait and try again when Directus is busy (its rate limit answers 429), restarting
 *  or unreachable. Without this, one refused photo out of hundreds fails the whole build. */
async function patientFetch(url: string, headers: Record<string, string> = {}): Promise<Response> {
  const tries = import.meta.env.DEV ? 1 : 6;
  for (let i = 1; ; i++) {
    const res = await fetch(url, { headers }).catch((err: Error) => err);
    const busy = res instanceof Error || res.status === 429 || res.status >= 500;
    if (busy && i < tries) {
      await wait(500 * 2 ** (i - 1) + Math.random() * 500);
      continue;
    }
    if (res instanceof Error) throw res;
    return res;
  }
}

async function get<T>(path: string): Promise<T> {
  const res = await patientFetch(DIRECTUS_URL + path, auth);
  if (!res.ok) throw new Error(`Directus ${path} -> ${res.status} ${await res.text()}`);
  return ((await res.json()) as { data: T }).data;
}

type DFile = { id: string; filename_download: string; type: string | null; uploaded_on: string | null; modified_on: string | null } | null;
type Gallery = { sort: number | null; directus_files_id: DFile }[] | null;

// ---------- images ----------
// The dev server links straight to Directus, so previews show new photos at once.
// A real build saves every image it uses into public/images/cms/<file id>-<version>/, so the site
// serves its own copies (with the usual smaller WebP versions from src/lib/images.ts) and
// keeps working when Directus is down. Directus is only needed while building.

const DOWNLOAD = !import.meta.env.DEV;
const CMS_DIR = '/images/cms';
const EXT: Record<string, string> = { 'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp', 'image/gif': '.gif', 'image/svg+xml': '.svg' };

/** When a file last changed, in milliseconds. Replacing a photo keeps its id but changes this. */
const changedAt = (f: NonNullable<DFile>) => new Date(f.modified_on ?? f.uploaded_on ?? 0).getTime();

/** "Sam's flash sheet (1).JPG" -> "sams-flash-sheet-1.jpg", with an extension matching the file type */
function safeName(f: NonNullable<DFile>) {
  const base = f.filename_download.replace(/\.[^.]+$/, '');
  const slug = base.normalize('NFKD').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'image';
  const ext = EXT[f.type ?? ''] ?? (f.filename_download.match(/\.[a-z0-9]+$/i)?.[0].toLowerCase() ?? '');
  return slug + ext;
}

const downloads = new Map<string, Promise<void>>();
let active = 0;
const queue: (() => void)[] = [];
/** At most six downloads at a time, so a build doesn't flood the server. */
async function limited<T>(fn: () => Promise<T>): Promise<T> {
  if (active >= 6) await new Promise<void>((r) => queue.push(r));
  active++;
  try {
    return await fn();
  } finally {
    active--;
    queue.shift()?.();
  }
}

/** Save a Directus file under public/, unless the copy there is already up to date. */
function download(f: NonNullable<DFile>, sitePath: string) {
  if (!downloads.has(f.id)) {
    downloads.set(
      f.id,
      limited(async () => {
        const dest = join(process.cwd(), 'public', sitePath);
        const changed = changedAt(f);
        const have = await stat(dest).catch(() => null);
        if (have && have.mtimeMs >= changed) return;
        // Cloudflare caches these addresses for 30 days, and a replaced photo keeps its id.
        // The change time gives each version its own address, so a build never gets the old one.
        // Asking without the key lets Cloudflare's copy answer, so a build only bothers Directus
        // for photos that are new. Photos are public; the key is only for one that isn't.
        const address = `${DIRECTUS_URL}/assets/${f.id}?v=${changed}`;
        let res = await patientFetch(address);
        if (res.status === 403 && TOKEN) res = await patientFetch(address, auth);
        if (!res.ok) throw new Error(`Directus file ${f.id} -> ${res.status}`);
        await mkdir(dirname(dest), { recursive: true });
        await writeFile(dest, new Uint8Array(await res.arrayBuffer()));
      }),
    );
  }
}

/** Wait for every image the loaders asked for. */
const downloaded = () => Promise.all(downloads.values());

/** A Directus file as an image address the site can use. */
function asset(f: DFile) {
  if (!f) return undefined;
  if (!DOWNLOAD) return `${DIRECTUS_URL}/assets/${f.id}/${encodeURIComponent(f.filename_download)}`;
  // The change time in the address lets browsers keep photos for good (public/_headers):
  // a replaced photo gets a new address.
  const sitePath = `${CMS_DIR}/${f.id}-${changedAt(f).toString(36)}/${safeName(f)}`;
  download(f, sitePath);
  return sitePath;
}
const gallery = (rows: Gallery) =>
  (rows ?? [])
    .slice()
    .sort((a, b) => (a.sort ?? 0) - (b.sort ?? 0))
    .map((r) => asset(r.directus_files_id))
    .filter(Boolean) as string[];

const FILE_FIELDS = ['id', 'filename_download', 'type', 'uploaded_on', 'modified_on'];
const FILE = (f: string) => FILE_FIELDS.map((k) => `${f}.${k}`);
const galleryFields = (field: string) => [`${field}.sort`, ...FILE_FIELDS.map((k) => `${field}.directus_files_id.${k}`)];
const GALLERY = galleryFields('gallery');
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
    const rows = await get<Record<string, any>[]>(`/items/pages${query(['*', ...FILE('image'), ...GALLERY, ...galleryFields('life_gallery')])}`);
    return rows.map(({ slug, body, image, gallery: g, life_gallery: life, ...p }) => ({
      id: slug,
      body,
      data: { ...p, image: asset(image), gallery: gallery(g), life_gallery: gallery(life) },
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
    load: async (ctx) => {
      const entries = await loaders[collection]();
      await downloaded();
      await save(ctx, entries);
    },
  };
}

// ---------- image sizes and smaller copies, for the dev server ----------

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
