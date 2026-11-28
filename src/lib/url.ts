import { marked } from 'marked';

const base = import.meta.env.BASE_URL.replace(/\/$/, '');

/** Prefix a site path (or a CMS image path like /images/x.jpg) with the deploy base. */
export function url(path: string): string {
  if (/^(https?:|mailto:|tel:|#)/.test(path)) return path;
  return base + (path.startsWith('/') ? path : `/${path}`);
}

/** Absolute URL on the production site, for link previews. */
export function absolute(path: string, site: URL | undefined): string {
  return new URL(url(path), site).toString();
}

/** Render a short Markdown string from a CMS text field. */
export function md(text: string | undefined): string {
  return text ? (marked.parse(text, { async: false }) as string) : '';
}
