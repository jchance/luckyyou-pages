import type { APIRoute, GetStaticPaths } from 'astro';
import { getCollection, type CollectionEntry } from 'astro:content';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import sharp from 'sharp';

// A 1200x630 link preview image for each event with a flyer: the whole flyer, centered
// on a blurred, darkened copy of itself, so portrait flyers aren't cropped in Slack or texts.

export const getStaticPaths = (async () => {
  const events = await getCollection('events');
  return events.filter((e) => e.data.image).map((event) => ({ params: { slug: event.id }, props: { event } }));
}) satisfies GetStaticPaths;

const W = 1200;
const H = 630;

export const GET: APIRoute = async ({ props }) => {
  const event = (props as { event: CollectionEntry<'events'> }).event;
  const src = event.data.image!;
  // A flyer from the Directus prototype is a URL; one from Pages CMS is a file in public/
  const flyer = /^https?:/.test(src)
    ? Buffer.from(await (await fetch(src)).arrayBuffer())
    : await readFile(join(process.cwd(), 'public', src));

  const background = await sharp(flyer)
    .resize(W, H, { fit: 'cover' })
    .blur(40)
    .modulate({ brightness: 0.45 })
    .toBuffer();
  const front = await sharp(flyer)
    .resize(W - 80, H - 60, { fit: 'inside' })
    .toBuffer();

  const image = await sharp(background)
    .composite([{ input: front, gravity: 'center' }])
    .jpeg({ quality: 82, mozjpeg: true })
    .toBuffer();

  return new Response(new Uint8Array(image), { headers: { 'Content-Type': 'image/jpeg' } });
};
