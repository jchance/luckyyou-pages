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

/** Render one line of Markdown (links, bold) from a CMS field, without a wrapping paragraph.
 *  Simple HTML such as <a href="..."> passes through, since only shop editors write these fields. */
export function mdInline(text: string | undefined): string {
  return text ? (marked.parseInline(text, { async: false }) as string) : '';
}

/** Render a short Markdown string from a CMS text field. */
export function md(text: string | undefined): string {
  return text ? (marked.parse(text, { async: false }) as string) : '';
}

/** "Traditional", "Traditional and blackwork", "Traditional, illustrative, and blackwork" */
export function styleList(styles: string[]): string {
  if (styles.length === 0) return '';
  const [first, ...rest] = styles;
  const items = [first, ...rest.map((s) => (/^[A-Z][a-z]/.test(s) ? s.toLowerCase() : s))];
  if (items.length === 1) return items[0];
  if (items.length === 2) return `${items[0]} and ${items[1]}`;
  return `${items.slice(0, -1).join(', ')}, and ${items[items.length - 1]}`;
}
