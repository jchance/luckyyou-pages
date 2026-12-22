import type { CollectionEntry } from 'astro:content';

// The shop's address and hours, for structured data and for sentences on the site.

type Shop = CollectionEntry<'settings'>['data'];

export const isClosed = (time: string) => time.trim().toLowerCase() === 'closed';

/** The first row of hours the shop is open, whatever order the rows are in. */
export const openRow = (site: Shop) => site.hours.find((h) => !isClosed(h.time));

/** "Griffin, GA 30223" split up for schema.org */
export function postalAddress(site: Shop) {
  const [locality, rest = ''] = site.address_line2.split(',').map((s) => s.trim());
  const [region, postalCode] = rest.split(/\s+/);
  return {
    '@type': 'PostalAddress',
    streetAddress: site.address_line1,
    addressLocality: locality,
    addressRegion: region,
    postalCode,
    addressCountry: 'US',
  };
}

const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const dayIndex = (s: string) => {
  const t = s.trim().toLowerCase().replace(/\.$/, '');
  return t.length < 3 ? -1 : DAYS.findIndex((d) => d.toLowerCase().startsWith(t.slice(0, 3)) && /^[a-z]+$/.test(t));
};

/** "Tuesday-Saturday" or "Mon, Wed and Fri" as a list of days; undefined if it isn't clear */
function parseDays(text: string): string[] | undefined {
  const out: string[] = [];
  for (const part of text.split(/,|&|\band\b/i).filter((p) => p.trim())) {
    const ends = part.split(/\s*[-–—]\s*|\s+(?:to|through)\s+/i).map(dayIndex);
    if (ends.length > 2 || ends.includes(-1)) return undefined;
    const [from, to = from] = ends;
    for (let i = from; ; i = (i + 1) % 7) {
      out.push(DAYS[i]);
      if (i === to) break;
    }
  }
  return out.length ? out : undefined;
}

/** "12–7 PM" or "11:30 AM - 7 PM" as 24-hour times; undefined if it isn't clear */
function parseTimes(text: string): { opens: string; closes: string } | undefined {
  const m = text
    .trim()
    .match(/^(\d{1,2})(?::(\d{2}))?\s*([ap])?\.?m?\.?\s*(?:[-–—]|to)\s*(\d{1,2})(?::(\d{2}))?\s*([ap])\.?m\.?$/i);
  if (!m) return undefined;
  const minutes = (h: string, min: string | undefined, half: string) =>
    ((Number(h) % 12) + (half.toLowerCase() === 'p' ? 12 : 0)) * 60 + Number(min ?? 0);
  if (Number(m[1]) > 12 || Number(m[4]) > 12) return undefined;
  const closes = minutes(m[4], m[5], m[6]);
  // "12–7 PM" means noon to 7; "10–7 PM" means 10 in the morning
  let opens = minutes(m[1], m[2], m[3] ?? m[6]);
  if (!m[3] && opens >= closes) opens = minutes(m[1], m[2], 'a');
  if (opens >= closes) return undefined;
  const clock = (n: number) => `${String(Math.floor(n / 60)).padStart(2, '0')}:${String(n % 60).padStart(2, '0')}`;
  return { opens: clock(opens), closes: clock(closes) };
}

/** Hours for search engines. Editors type hours as plain text, so if any row can't be read
 *  for certain, leave hours out: no hours is better than wrong ones. */
export function openingHours(site: Shop) {
  const spec = [];
  for (const h of site.hours) {
    if (isClosed(h.time)) continue;
    const days = parseDays(h.days);
    const times = parseTimes(h.time);
    if (!days || !times) {
      console.warn(`[hours] Can't read "${h.days}: ${h.time}" for search engines; leaving hours out of the business data.`);
      return undefined;
    }
    spec.push({ '@type': 'OpeningHoursSpecification', dayOfWeek: days, ...times });
  }
  return spec.length ? spec : undefined;
}
