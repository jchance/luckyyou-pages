import { getCollection, type CollectionEntry } from 'astro:content';
import { listed } from './content';

/** The shop's time zone. Event times in the CMS are local wall-clock times here. */
export const TIME_ZONE = 'America/New_York';

type Event = CollectionEntry<'events'>;

/** Minutes the time zone is ahead of UTC at a given instant (negative for US zones). */
function zoneOffset(ts: number): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: TIME_ZONE,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).formatToParts(new Date(ts));
  const get = (type: string) => Number(parts.find((p) => p.type === type)!.value);
  return (Date.UTC(get('year'), get('month') - 1, get('day'), get('hour'), get('minute')) - ts) / 60000;
}

/** Turn a local wall time ("2026-12-13T14:00" or "2026-12-13") into a real instant. */
export function toInstant(wall: string): Date {
  const [date, time = '00:00'] = wall.split('T');
  const [y, m, d] = date.split('-').map(Number);
  const [hh, mm] = time.split(':').map(Number);
  const guess = Date.UTC(y, m - 1, d, hh, mm);
  let ts = guess - zoneOffset(guess) * 60000;
  ts = guess - zoneOffset(ts) * 60000; // second pass settles daylight-saving edges
  return new Date(ts);
}

/** ISO 8601 with the zone offset, e.g. 2026-12-13T14:00:00-05:00 (for search engines). */
export function toIsoWithOffset(wall: string): string {
  const instant = toInstant(wall);
  const offset = zoneOffset(instant.getTime());
  const sign = offset < 0 ? '-' : '+';
  const abs = Math.abs(offset);
  const pad = (n: number) => String(n).padStart(2, '0');
  const [date, time = '00:00'] = wall.split('T');
  return `${date}T${time}:00${sign}${pad(Math.floor(abs / 60))}:${pad(abs % 60)}`;
}

export const isAllDay = (e: Event) => !e.data.start.includes('T');

/** When the event is over: its end time, or the end of its start day. */
export function endsAt(e: Event): Date {
  if (e.data.end) {
    const end = e.data.end.includes('T') ? e.data.end : `${e.data.end}T23:59`;
    return toInstant(end);
  }
  return toInstant(`${e.data.start.slice(0, 10)}T23:59`);
}

export const startsAt = (e: Event) => toInstant(e.data.start);

const fmt = (opts: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('en-US', { timeZone: TIME_ZONE, ...opts });
const dayFmt = fmt({ weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });
const shortDayFmt = fmt({ weekday: 'short', month: 'short', day: 'numeric' });
const timeFmt = fmt({ hour: 'numeric', minute: '2-digit' });
const monthFmt = fmt({ month: 'short' });
const dateNumFmt = fmt({ day: 'numeric' });

const time = (d: Date) => timeFmt.format(d).replace(':00', '').replace(' AM', ' am').replace(' PM', ' pm');

/** "Saturday, December 13, 2026" */
export const formatDay = (e: Event) => dayFmt.format(startsAt(e));
/** "Sat, Dec 13" */
export const formatShortDay = (e: Event) => shortDayFmt.format(startsAt(e));
/** For a calendar-style date badge */
export const badge = (e: Event) => ({ month: monthFmt.format(startsAt(e)), day: dateNumFmt.format(startsAt(e)) });

/** "2–7 pm", "2 pm", or "All day". Multi-day events show the end date. */
export function formatTime(e: Event): string {
  if (isAllDay(e)) {
    if (e.data.end && e.data.end.slice(0, 10) !== e.data.start.slice(0, 10)) {
      return `Through ${shortDayFmt.format(toInstant(e.data.end.slice(0, 10)))}`;
    }
    return 'All day';
  }
  const start = startsAt(e);
  if (!e.data.end) return time(start);
  const end = toInstant(e.data.end.includes('T') ? e.data.end : `${e.data.end}T23:59`);
  if (e.data.end.slice(0, 10) !== e.data.start.slice(0, 10)) {
    return `${time(start)} to ${shortDayFmt.format(end)}, ${time(end)}`;
  }
  return `${time(start)}–${time(end)}`.replace(/ (am|pm)–(.+) \1$/, '–$2 $1');
}

/** All events, split into upcoming (soonest first) and past (most recent first), as of build time. */
export async function getEvents(now = new Date()) {
  const all = listed(await getCollection('events'));
  const upcoming = all.filter((e) => endsAt(e) >= now).sort((a, b) => +startsAt(a) - +startsAt(b));
  const past = all.filter((e) => endsAt(e) < now).sort((a, b) => +startsAt(b) - +startsAt(a));
  return { all, upcoming, past };
}
