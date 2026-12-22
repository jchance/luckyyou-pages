import type { APIRoute, GetStaticPaths } from 'astro';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import sharp from 'sharp';
import { allImages, imageSize, THUMB_WIDTHS, thumbPath, VIEWER_WIDTH } from '../../../lib/images';

// Builds /thumbs/<width>/images/….webp for every image in public/images.
// Only widths smaller than the original are generated.

export const getStaticPaths = (async () => {
  const paths = [];
  for (const src of await allImages()) {
    const { width } = await imageSize(src);
    for (const w of [...THUMB_WIDTHS, VIEWER_WIDTH]) {
      if (w >= width) continue;
      paths.push({ params: { w: String(w), path: thumbPath(src, w).replace(`/thumbs/${w}/`, '') }, props: { src, w } });
    }
  }
  return paths;
}) satisfies GetStaticPaths;

export const GET: APIRoute = async ({ props }) => {
  const { src, w } = props as { src: string; w: number };
  const input = await readFile(join(process.cwd(), 'public', src));
  const output = await sharp(input).rotate().resize({ width: w }).webp({ quality: 72 }).toBuffer();
  return new Response(new Uint8Array(output), { headers: { 'Content-Type': 'image/webp' } });
};
