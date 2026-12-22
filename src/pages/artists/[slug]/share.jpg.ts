import type { APIRoute, GetStaticPaths } from 'astro';
import { getCollection, type CollectionEntry } from 'astro:content';
import { sharePreview } from '../../../lib/share';

// Each artist's link preview: their portrait beside two of their tattoos.

export const getStaticPaths = (async () =>
  (await getCollection('artists')).map((artist) => ({ params: { slug: artist.id }, props: { artist } }))) satisfies GetStaticPaths;

export const GET: APIRoute = ({ props }) => {
  const a = (props as { artist: CollectionEntry<'artists'> }).artist.data;
  return sharePreview([a.portrait ?? a.photo, ...a.gallery.slice(0, 2)]);
};
