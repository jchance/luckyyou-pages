import { defineCollection } from 'astro:content';
import { glob } from 'astro/loaders';
import { z } from 'astro/zod';

// Everything Pages CMS can edit lives in src/content/ (text) and public/images/ (media).
// Keep these schemas in step with the fields in .pages.yml.

const image = z.string().regex(/^\/images\//, 'Image paths start with /images/');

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
    hours: z.array(z.object({ days: z.string(), time: z.string() })),
    review_url: z.string().url(),
    map_query: z.string(),
    instagram: z.string().url().optional(),
    facebook: z.string().url().optional(),
    tiktok: z.string().url().optional(),
    booking_form_endpoint: z.string().optional(),
    credit: z.string().optional(),
  }),
});

const pages = defineCollection({
  loader: glob({ base: './src/content/pages', pattern: '*.md' }),
  schema: z.object({
    title: z.string(),
    description: z.string().optional(),
    heading: z.string().optional(),
    intro: z.string().optional(),
    award: z.string().optional(),
    hero_image: image.optional(),
    image: image.optional(),
    gallery: z.array(image).default([]),
    tabs: z
      .array(
        z.object({
          title: z.string(),
          items: z.array(z.object({ title: z.string(), body: z.string() })).default([]),
          note: z.string().optional(),
        }),
      )
      .default([]),
    // Booking form choices
    sizes: z.array(z.string()).default([]),
    days: z.array(z.string()).default([]),
    timelines: z.array(z.string()).default([]),
    budgets: z.array(z.string()).default([]),
    consent: z.string().optional(),
  }),
});

const artists = defineCollection({
  loader: glob({ base: './src/content/artists', pattern: '*.md' }),
  schema: z.object({
    name: z.string(),
    short_name: z.string(),
    role: z.enum(['Tattoo artist', 'Piercer']).default('Tattoo artist'),
    order: z.number().default(99),
    photo: image,
    portrait: image.optional(),
    instagram: z.string().url().optional(),
    booking_url: z.string().optional(),
    gallery: z.array(image).default([]),
  }),
});

export const collections = { settings, pages, artists };
