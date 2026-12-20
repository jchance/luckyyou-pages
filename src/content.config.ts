import { defineCollection } from 'astro:content';
import { glob } from 'astro/loaders';
import { z } from 'astro/zod';
import { directusLoader, fromDirectus } from './lib/directus';

// Everything Pages CMS can edit lives in src/content/ (text) and public/images/ (media).
// Keep these schemas in step with the fields in .pages.yml.
// With CONTENT_SOURCE=directus in .env, the same collections load from the local Directus
// prototype instead (src/lib/directus.ts).
const source = (name: 'settings' | 'pages' | 'artists' | 'events', fileLoader: ReturnType<typeof glob>) =>
  fromDirectus ? directusLoader(name) : fileLoader;

// Pages CMS can save a cleared field as '' or null, so optional fields treat both as missing.
const blank = z.union([z.literal(''), z.null()]).transform(() => undefined);
const optional = <T extends z.ZodType>(schema: T) => z.union([schema, blank]).optional();
const list = <T extends z.ZodType>(schema: T) =>
  z.union([z.array(schema), z.null()]).optional().transform((v) => v ?? []);

// A file in public/images, or (from Directus) a full image URL
const image = z.string().regex(/^(\/images\/|https?:\/\/)/, 'Image paths start with /images/');
const link = z.url();

const settings = defineCollection({
  loader: source('settings', glob({ base: './src/content/settings', pattern: '*.yml' })),
  schema: z.object({
    name: z.string(),
    description: z.string(),
    logo: image,
    address_line1: z.string(),
    address_line2: z.string(),
    phone: z.string(),
    email: z.string(),
    hours: list(z.object({ days: z.string(), time: z.string() })),
    review_url: link,
    map_query: z.string(),
    map_location: optional(z.string()),
    instagram: optional(link),
    facebook: optional(link),
    tiktok: optional(link),
    credit: optional(z.string()),
    accounts_note: optional(z.string()),
  }),
});

const pages = defineCollection({
  loader: source('pages', glob({ base: './src/content/pages', pattern: '*.md' })),
  schema: z.object({
    title: z.string(),
    description: optional(z.string()),
    heading: optional(z.string()),
    intro: optional(z.string()),
    award: optional(z.string()),
    image: optional(image),
    gallery: list(image),
    /** Shop page only: conventions, guest spots, events and the crew (Directus) */
    life_gallery: list(image),
    tabs: list(
      z.object({
        title: z.string(),
        items: list(z.object({ title: z.string(), answer: optional(z.string()) })),
        note: optional(z.string()),
      }),
    ),
  }),
});

const artists = defineCollection({
  loader: source('artists', glob({ base: './src/content/artists', pattern: '*.md' })),
  schema: z.object({
    name: z.string(),
    short_name: z.string(),
    role: z.union([z.string(), blank]).transform((v) => v || 'Tattoo Artist'),
    styles: list(z.string()).transform((v) => v.map((s) => s.trim()).filter(Boolean)),
    order: z.union([z.number(), blank]).transform((v) => v ?? 99),
    photo: image,
    portrait: optional(image),
    links: list(link),
    /** Older content kept a single Instagram link; it's folded into links. */
    instagram: optional(link),
    booking_url: optional(z.string()),
    has_flash: z.union([z.boolean(), blank]).transform((v) => v === true),
    gallery: list(image),
    /** Only set in the local Directus preview: a draft that isn't on the real site */
    draft: z.boolean().default(false),
  }).transform(({ instagram, links, ...rest }) => ({
    ...rest,
    links: [...new Set([...(instagram ? [instagram] : []), ...links])],
  })),
});

// Event times are local wall-clock times in the shop's time zone, as Pages CMS saves them
// ("2026-12-13T14:00"). YAML may read a bare date ("2026-12-13") as a Date, so accept both.
const wallTime = z
  .union([z.string(), z.date()])
  .transform((v) => (v instanceof Date ? v.toISOString().slice(0, 10) : v.trim().replace(' ', 'T').slice(0, 16)))
  .refine((v) => /^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2})?$/.test(v), 'Use a date like 2026-12-13 or 2026-12-13T14:00');

const events = defineCollection({
  loader: source('events', glob({ base: './src/content/events', pattern: '*.md' })),
  schema: z.object({
    title: z.string(),
    start: wallTime,
    end: optional(wallTime),
    summary: optional(z.string()),
    image: optional(image),
    image_alt: optional(z.string()),
    location: optional(z.string()),
    link: optional(link),
    link_label: optional(z.string()),
    /** Only set in the local Directus preview: a draft that isn't on the real site */
    draft: z.boolean().default(false),
  })
    // The CMS can't stop an end time earlier than the start (say, after only the start date
    // was changed). Ignore that end rather than fail the build, so the event still shows correctly.
    .transform((e) => {
      if (!e.end) return e;
      const end = e.end.includes('T') ? e.end : `${e.end}T23:59`;
      if (end >= e.start) return e;
      console.warn(`[events] "${e.title}" ends (${e.end}) before it starts (${e.start}); ignoring the end time.`);
      return { ...e, end: undefined };
    }),
});

export const collections = { settings, pages, artists, events };
