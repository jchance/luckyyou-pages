import type { APIRoute, GetStaticPaths } from 'astro';
import { getCollection, getEntry, type CollectionEntry } from 'astro:content';
import { absolute } from '../../lib/url';
import { endsAt, isAllDay, startsAt } from '../../lib/events';

// An "Add to calendar" file for each event: /events/<slug>.ics

export const getStaticPaths = (async () => {
  const events = await getCollection('events');
  return events.map((event) => ({ params: { slug: event.id }, props: { event } }));
}) satisfies GetStaticPaths;

const utc = (d: Date) => d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
const dateOnly = (wall: string) => wall.slice(0, 10).replace(/-/g, '');
const escape = (s: string) => s.replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/([,;])/g, '\\$1');

/** iCalendar lines must be folded at 75 octets. */
const fold = (line: string) => {
  const out: string[] = [];
  let rest = line;
  while (Buffer.byteLength(rest) > 75) {
    let cut = 75;
    while (Buffer.byteLength(rest.slice(0, cut)) > 75) cut--;
    out.push(rest.slice(0, cut));
    rest = ' ' + rest.slice(cut);
  }
  out.push(rest);
  return out.join('\r\n');
};

export const GET: APIRoute = async ({ props, site }) => {
  const event = (props as { event: CollectionEntry<'events'> }).event;
  const e = event.data;
  const shop = (await getEntry('settings', 'site'))!.data;
  const page = absolute(`/events/${event.id}/`, site);

  let when: string[];
  if (isAllDay(event)) {
    // All-day events end the day after their last day.
    const last = new Date(`${(e.end ?? e.start).slice(0, 10)}T00:00:00Z`);
    last.setUTCDate(last.getUTCDate() + 1);
    when = [`DTSTART;VALUE=DATE:${dateOnly(e.start)}`, `DTEND;VALUE=DATE:${last.toISOString().slice(0, 10).replace(/-/g, '')}`];
  } else {
    const end = e.end ? endsAt(event) : new Date(startsAt(event).getTime() + 2 * 60 * 60 * 1000);
    when = [`DTSTART:${utc(startsAt(event))}`, `DTEND:${utc(end)}`];
  }

  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    `PRODID:-//${shop.name}//Events//EN`,
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:${event.id}@${new URL(page).host}`,
    `DTSTAMP:${utc(new Date())}`,
    ...when,
    `SUMMARY:${escape(e.title)}`,
    `LOCATION:${escape(e.location ?? `${shop.name}, ${shop.address_line1}, ${shop.address_line2}`)}`,
    `DESCRIPTION:${escape([e.summary, page].filter(Boolean).join('\n\n'))}`,
    `URL:${page}`,
    'END:VEVENT',
    'END:VCALENDAR',
  ];

  return new Response(lines.map(fold).join('\r\n') + '\r\n', {
    headers: { 'Content-Type': 'text/calendar; charset=utf-8' },
  });
};
