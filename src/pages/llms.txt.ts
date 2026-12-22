import type { APIRoute } from 'astro';
import { getCollection, getEntry } from 'astro:content';
import { absolute, styleList } from '../lib/url';
import { listed } from '../lib/content';
import { formatDay, formatTime, getEvents } from '../lib/events';

// /llms.txt: a plain-text summary of the shop for AI assistants (https://llmstxt.org).
// Built from the same content as the pages, so it updates whenever the content does.

/** Markdown links and simple HTML from CMS fields, reduced to plain text. */
const plain = (s: string) =>
  s
    .replace(/<[^>]+>/g, '')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/\*\*?([^*]+)\*\*?/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();

/** The first paragraph of a Markdown body, skipping a "coming soon" placeholder. */
function firstParagraph(body: string | undefined) {
  const text = plain((body ?? '').trim().split(/\n\s*\n/)[0] ?? '');
  return /coming soon/i.test(text) ? '' : text;
}

export const GET: APIRoute = async ({ site }) => {
  const shop = (await getEntry('settings', 'site'))!.data;
  const home = (await getEntry('pages', 'home'))!.data;
  const pages = Object.fromEntries((await getCollection('pages')).map((p) => [p.id, p.data]));
  const artists = listed(await getCollection('artists')).sort((a, b) => a.data.order - b.data.order);
  const { upcoming } = await getEvents();
  const link = (path: string) => absolute(path, site);

  const lines: string[] = [];
  lines.push(`# ${shop.name}`, '', `> ${plain(shop.description)}`, '');
  if (home.intro) lines.push(plain(home.intro), '');
  if (home.award) lines.push(plain(home.award), '');

  lines.push('## Visit and contact', '');
  lines.push(`- Address: ${shop.address_line1}, ${shop.address_line2}`);
  for (const h of shop.hours) lines.push(`- ${h.days}: ${h.time}`);
  lines.push(`- Phone: ${shop.phone}`);
  lines.push(`- Email: ${shop.email}`);
  for (const [name, url] of [
    ['Instagram', shop.instagram],
    ['Facebook', shop.facebook],
    ['TikTok', shop.tiktok],
  ] as const) {
    if (url) lines.push(`- ${name}: ${url}`);
  }
  lines.push(`- Reviews: ${shop.review_url}`, '');

  lines.push('## Artists', '');
  if (pages.book?.intro) lines.push(plain(pages.book.intro), '');
  if (pages.book?.warning) lines.push(plain(pages.book.warning), '');
  for (const { id, data: a, body } of artists) {
    const details = [a.role, a.styles.length ? styleList(a.styles) : '', firstParagraph(body)].filter(Boolean);
    lines.push(`- [${a.name}](${link(`/artists/${id}/`)}): ${details.join('. ')}`);
    if (a.booking_url) lines.push(`  - Book with ${a.short_name}: ${a.booking_url}`);
  }
  lines.push('');

  lines.push('## Events', '');
  if (upcoming.length === 0) lines.push('No upcoming events right now.');
  for (const e of upcoming) {
    const summary = e.data.summary ? `. ${plain(e.data.summary)}` : '';
    lines.push(`- [${e.data.title}](${link(`/events/${e.id}/`)}): ${formatDay(e)}, ${formatTime(e)}${summary}`);
  }
  lines.push('');

  lines.push('## Pages', '');
  lines.push(`- [Home](${link('/')})`);
  for (const [id, path] of [
    ['shop', '/shop/'],
    ['book', '/book/'],
    ['events', '/events/'],
    ['aftercare', '/aftercare/'],
  ] as const) {
    const p = pages[id];
    if (p) lines.push(`- [${p.title}](${link(path)})${p.description ? `: ${plain(p.description)}` : ''}`);
  }
  lines.push(`- [Artists](${link('/artists/')})`);

  return new Response(lines.join('\n') + '\n', {
    headers: { 'Content-Type': 'text/plain; charset=utf-8' },
  });
};
