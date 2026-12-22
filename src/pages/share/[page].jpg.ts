import type { APIRoute, GetStaticPaths } from 'astro';
import { sharePhotos } from '../../lib/share-pages';
import { sharePreview } from '../../lib/share';

// Link previews for the main pages. src/lib/share-pages.ts picks the photos.

export const getStaticPaths = (async () =>
  Object.entries(await sharePhotos()).map(([page, photos]) => ({ params: { page }, props: { photos } }))) satisfies GetStaticPaths;

export const GET: APIRoute = ({ props }) => sharePreview((props as { photos: string[] }).photos);
