import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import sharp from 'sharp';

// 1200x630 link preview images for Slack, texts and social posts: photos side by side above
// a black strip with the shop's gold lettering. Made at build time from the pages' own photos.

const W = 1200;
const H = 630;
const STRIP = 100;
const GAP = 6;

/** An image from public/, or straight from Directus on the dev server */
export async function loadImage(src: string): Promise<Buffer> {
  return /^https?:/.test(src)
    ? Buffer.from(await (await fetch(src)).arrayBuffer())
    : readFile(join(process.cwd(), 'public', src));
}

/** Response with a preview made from one to five photos */
export async function sharePreview(photos: string[]): Promise<Response> {
  const h = H - STRIP;
  const w = Math.floor((W - GAP * (photos.length - 1)) / photos.length);
  const tiles = await Promise.all(
    photos.map(async (src, i) => ({
      // rotate() applies a phone photo's own orientation; "attention" keeps the subject in frame
      input: await sharp(await loadImage(src))
        .rotate()
        .resize(i === photos.length - 1 ? W - i * (w + GAP) : w, h, { fit: 'cover', position: 'attention' })
        .toBuffer(),
      left: i * (w + GAP),
      top: 0,
    })),
  );
  const wordmark = await sharp(await loadImage('/images/site/wordmark-header.svg'), { density: 200 })
    .resize({ width: 560 })
    .png()
    .toBuffer({ resolveWithObject: true });
  const image = await sharp({ create: { width: W, height: H, channels: 3, background: '#000' } })
    .composite([
      ...tiles,
      { input: wordmark.data, left: Math.round((W - wordmark.info.width) / 2), top: h + Math.round((STRIP - wordmark.info.height) / 2) },
    ])
    .jpeg({ quality: 82, mozjpeg: true })
    .toBuffer();
  return new Response(new Uint8Array(image), { headers: { 'Content-Type': 'image/jpeg' } });
}
