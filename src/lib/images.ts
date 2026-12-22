import { readdir } from 'node:fs/promises';
import { join, relative } from 'node:path';
import sharp from 'sharp';
import { url } from './url';
import { isDirectusAsset, directusImageSize, directusThumb } from './directus';

// Smaller WebP copies of every image in public/images, generated at build time
// (see src/pages/thumbs/[w]/[...path].ts), including the Directus images a build saves
// under public/images/cms. The originals stay untouched.

export const THUMB_WIDTHS = [400, 800] as const;
/** The photo viewer's size. Wider originals get a copy this wide; the rest are used as they are. */
export const VIEWER_WIDTH = 1600;
const PUBLIC = join(process.cwd(), 'public');
const RASTER = /\.(jpe?g|png|webp)$/i;

/** "/images/artists/sam/sam-001.jpg" -> "/thumbs/400/images/artists/sam/sam-001.webp" */
export const thumbPath = (src: string, w: number) => `/thumbs/${w}${src.replace(RASTER, '.webp')}`;

/** Every raster image under public/images, as site paths like "/images/…". */
export async function allImages(): Promise<string[]> {
  const out: string[] = [];
  async function walk(dir: string) {
    for (const entry of await readdir(dir, { withFileTypes: true })) {
      const full = join(dir, entry.name);
      if (entry.isDirectory()) await walk(full);
      else if (RASTER.test(entry.name)) out.push('/' + relative(PUBLIC, full).split('\\').join('/'));
    }
  }
  await walk(join(PUBLIC, 'images'));
  return out;
}

const sizeCache = new Map<string, Promise<{ width: number; height: number }>>();

/** Pixel size of a public image (cached per build). */
export function imageSize(src: string) {
  if (!sizeCache.has(src)) {
    sizeCache.set(
      src,
      sharp(join(PUBLIC, src))
        .metadata()
        .then((m) => ({ width: m.width ?? 0, height: m.height ?? 0 })),
    );
  }
  return sizeCache.get(src)!;
}

/** The address of the copy the photo viewer opens */
export async function viewerSrc(src: string) {
  if (isDirectusAsset(src)) {
    const { width } = await directusImageSize(src);
    return width > VIEWER_WIDTH ? directusThumb(src, VIEWER_WIDTH) : src;
  }
  if (!RASTER.test(src)) return url(src);
  const { width } = await imageSize(src);
  return url(width > VIEWER_WIDTH ? thumbPath(src, VIEWER_WIDTH) : src);
}

/** src, srcset, and intrinsic size for an <img>. Non-raster images (SVG) pass through. */
export async function responsive(src: string) {
  // Images from the Directus prototype: Directus knows their size and makes the smaller copies.
  if (isDirectusAsset(src)) {
    const { width, height } = await directusImageSize(src);
    const candidates = THUMB_WIDTHS.filter((w) => w < width).map((w) => `${directusThumb(src, w)} ${w}w`);
    return { src, srcset: width ? [...candidates, `${src} ${width}w`].join(', ') : undefined, width: width || undefined, height: height || undefined };
  }
  if (!RASTER.test(src)) return { src: url(src), srcset: undefined, width: undefined, height: undefined };
  const { width, height } = await imageSize(src);
  const candidates = THUMB_WIDTHS.filter((w) => w < width).map((w) => `${url(thumbPath(src, w))} ${w}w`);
  return {
    src: url(src),
    srcset: [...candidates, `${url(src)} ${width}w`].join(', '),
    width,
    height,
  };
}
