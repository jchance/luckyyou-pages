import { defineCollection } from 'astro:content';
import { glob } from 'astro/loaders';
import { z } from 'astro/zod';

// Everything Pages CMS can edit lives in src/content/ (text) and public/images/ (media).
// Keep these schemas in step with the fields in .pages.yml.

// Pages CMS can save a cleared field as '' or null, so optional fields treat both as missing.
const blank = z.union([z.literal(''), z.null()]).transform(() => undefined);
const optional = <T extends z.ZodType>(schema: T) => z.union([schema, blank]).optional();
const list = <T extends z.ZodType>(schema: T) =>
  z.union([z.array(schema), z.null()]).optional().transform((v) => v ?? []);

const image = z.string().regex(/^\/images\//, 'Image paths start with /images/');
const link = z.url();

const settings = defineCollection({
  loader: glob({ base: './src/content/settings', pattern: '*.yml' }),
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
    instagram: optional(link),
    facebook: optional(link),
    tiktok: optional(link),
    booking_form_endpoint: optional(z.string()),
    credit: optional(z.string()),
  }),
});

const pages = defineCollection({
  loader: glob({ base: './src/content/pages', pattern: '*.md' }),
  schema: z.object({
    title: z.string(),
    description: optional(z.string()),
    heading: optional(z.string()),
    intro: optional(z.string()),
    award: optional(z.string()),
    hero_image: optional(image),
    image: optional(image),
    gallery: list(image),
    tabs: list(
      z.object({
        title: z.string(),
        items: list(z.object({ title: z.string(), answer: optional(z.string()) })),
        note: optional(z.string()),
      }),
    ),
    // Booking form choices
    sizes: list(z.string()),
    days: list(z.string()),
    timelines: list(z.string()),
    budgets: list(z.string()),
    consent: optional(z.string()),
  }),
});

const artists = defineCollection({
  loader: glob({ base: './src/content/artists', pattern: '*.md' }),
  schema: z.object({
    name: z.string(),
    short_name: z.string(),
    role: z.union([z.enum(['Tattoo artist', 'Piercer']), blank]).transform((v) => v ?? 'Tattoo artist'),
    order: z.union([z.number(), blank]).transform((v) => v ?? 99),
    photo: image,
    portrait: optional(image),
    instagram: optional(link),
    booking_url: optional(z.string()),
    gallery: list(image),
  }),
});

export const collections = { settings, pages, artists };
