import { getCollection } from 'astro:content';
import { listed } from './content';

/** The photos in each main page's link preview. Pages with no photos are left out, and use
 *  the shop's logo instead. */
export async function sharePhotos(): Promise<Record<string, string[]>> {
  const pages = Object.fromEntries((await getCollection('pages')).map((p) => [p.id, p.data]));
  const artists = listed(await getCollection('artists')).sort((a, b) => a.data.order - b.data.order);
  const people = artists.map((a) => a.data.photo).slice(0, 5);
  const all: Record<string, (string | undefined)[]> = {
    home: artists.map((a) => a.data.gallery[0]).slice(0, 4),
    artists: people,
    book: people,
    shop: [pages.shop?.image, ...(pages.shop?.gallery ?? []).slice(0, 2)],
    aftercare: [pages.aftercare?.image],
    events: [pages.events?.image],
  };
  return Object.fromEntries(
    Object.entries(all)
      .map(([page, photos]) => [page, photos.filter((p): p is string => Boolean(p))] as const)
      .filter(([, photos]) => photos.length > 0),
  );
}

/** A page's link preview for Base's shareImage, if it has one */
export async function pageShare(page: string, alt: string) {
  return (await sharePhotos())[page] ? { src: `/share/${page}.jpg`, alt } : undefined;
}
