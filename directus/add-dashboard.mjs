// The "Website content" dashboard in Insights, for the owners (and admins): what's on the
// site, what's waiting in drafts, what's coming up, who's adding photos, and recent edits.
// Owners can view it but not change it. Artists don't see Insights.
// Safe to run again: it rebuilds this dashboard's panels each time, so run it again after
// adding or removing an artist to update the per-artist photo counts.
// Run from the repo root: node directus/add-dashboard.mjs
// For the server: DIRECTUS_API=https://cms.luckyyoutattooemporium.com
//   DIRECTUS_ENV_FILE=directus/.env.production node directus/add-dashboard.mjs
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

const ROOT = new URL('..', import.meta.url).pathname;
const API = process.env.DIRECTUS_API ?? 'http://localhost:8055';

const env = Object.fromEntries(
  (await readFile(process.env.DIRECTUS_ENV_FILE ?? join(ROOT, 'directus/.env'), 'utf8'))
    .split('\n')
    .filter((l) => /^[A-Z_]+=/.test(l))
    .map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1)]),
);

// ADMIN_TOKEN (the "Scripts" login's key, in directus/.env.production) works with two-factor
// on. Without it, sign in with the admin email and password.
async function signIn() {
  if (env.ADMIN_TOKEN) return env.ADMIN_TOKEN;
  const login = await fetch(API + '/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: env.ADMIN_EMAIL, password: env.ADMIN_PASSWORD }),
  }).then((r) => r.json());
  if (login.data) return login.data.access_token;
  console.error(`Sign-in failed: ${login.errors?.[0]?.message ?? 'unknown error'}`);
  if (login.errors?.[0]?.extensions?.code === 'INVALID_OTP') console.error('Two-factor is on: add ADMIN_TOKEN to the env file (see directus/README.md).');
  process.exit(1);
}
const token = await signIn();

async function api(method, path, body) {
  const res = await fetch(API + path, {
    method,
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: body && JSON.stringify(body),
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`${method} ${path} -> ${res.status} ${text}`);
  return text ? JSON.parse(text).data : null;
}

const NAME = 'Website content';
const GOLD = '#C9A45C';
const RED = '#E35169';
// Not the gallery link tables: a photo added to a gallery already shows as a new photo and in the counts
const SITE_COLLECTIONS = ['artists', 'events', 'pages', 'shop_info', 'directus_files'];

// ---------- the dashboard ----------
let [dashboard] = await api('GET', `/dashboards?filter[name][_eq]=${encodeURIComponent(NAME)}&fields=id`);
const details = {
  name: NAME,
  icon: 'dashboard',
  color: GOLD,
  note: "What's on the site, what's in drafts, what's coming up, and who's adding photos.",
};
if (dashboard) await api('PATCH', `/dashboards/${dashboard.id}`, details);
else dashboard = await api('POST', '/dashboards', details);

// Start over with this dashboard's panels
const old = await api('GET', `/panels?filter[dashboard][_eq]=${dashboard.id}&fields=id&limit=-1`);
if (old.length) await api('DELETE', '/panels', old.map((p) => p.id));

const published = { status: { _eq: 'published' } };
const draft = { status: { _neq: 'published' } };
const upcoming = { _or: [{ start: { _gte: '$NOW' } }, { end: { _gte: '$NOW' } }] };
const metric = (name, note, collection, filter, extra = {}) => ({
  type: 'metric',
  name,
  note,
  show_header: true,
  options: { collection, field: 'id', function: 'count', filter, fontSize: 'large', ...extra },
});
// Turn a draft count red when something is waiting
const redWhenAny = { conditionalFormatting: [{ operator: '>', value: 0, color: RED }] };

// Each row of the grid: [panel, width, height]. 55 units fit a laptop screen with both side menus open.
const rows = [
  [
    [metric('Artists on the site', 'Published artist pages.', 'artists', published), 11, 6],
    [metric('Artists in draft', "Profiles that aren't on the site yet.", 'artists', draft, redWhenAny), 11, 6],
    [metric('Upcoming events', 'Published events that haven\'t ended.', 'events', { _and: [published, upcoming] }), 11, 6],
    [metric('Events in draft', "Events that aren't on the site yet.", 'events', draft, redWhenAny), 11, 6],
    [metric('Photos in the library', 'Every photo uploaded to Directus.', 'directus_files', {}), 11, 6],
  ],
  [
    [
      {
        type: 'list',
        name: 'Coming up',
        note: 'Published events, soonest first. Click one to open it.',
        show_header: true,
        options: {
          collection: 'events',
          limit: 8,
          sortField: 'start',
          sortDirection: 'asc',
          displayTemplate: '{{title}} · {{start}}',
          linkToItem: true,
          filter: { _and: [published, upcoming] },
        },
      },
      27,
      14,
    ],
    [
      {
        type: 'list',
        name: 'Recent edits',
        note: 'The last changes to artists, events, pages, shop info and photos.',
        show_header: true,
        options: {
          collection: 'directus_activity',
          limit: 12,
          sortField: 'timestamp',
          sortDirection: 'desc',
          displayTemplate: '{{timestamp}} · {{user.first_name}} · {{action}} · {{collection}}',
          filter: { _and: [{ collection: { _in: SITE_COLLECTIONS } }, { action: { _in: ['create', 'update', 'delete'] } }] },
        },
      },
      28,
      14,
    ],
  ],
  [
    [
      {
        type: 'time-series',
        name: 'Photos added',
        note: 'Photos uploaded each week.',
        show_header: true,
        options: {
          collection: 'directus_files',
          dateField: 'uploaded_on',
          valueField: 'id',
          function: 'count',
          precision: 'week',
          range: '6 months',
          color: GOLD,
        },
      },
      55,
      12,
    ],
  ],
];

// One count per artist, so it's easy to see who's keeping their gallery up to date
const artists = await api('GET', '/items/artists?fields=id,short_name,status&sort=sort&limit=-1');
const perArtist = artists.map((a) => [
  metric(`${a.short_name}'s photos`, `Photos in ${a.short_name}'s gallery${a.status === 'published' ? '' : ' (draft profile)'}.`, 'artists_files', { artists_id: { id: { _eq: a.id } } }),
  11,
  6,
]);
for (let i = 0; i < perArtist.length; i += 5) rows.push(perArtist.slice(i, i + 5));

let y = 1;
const panels = [];
for (const row of rows) {
  let x = 1;
  for (const [panel, width, height] of row) {
    panels.push({ ...panel, dashboard: dashboard.id, position_x: x, position_y: y, width, height });
    x += width;
  }
  y += Math.max(...row.map(([, , h]) => h));
}
await api('POST', '/panels', panels);
console.log(`"${NAME}" dashboard: ${panels.length} panels`);

// ---------- who can see it ----------
// Owners: view dashboards and read the edit history the "Recent edits" panel lists (without the
// IP address and browser details Directus also records). Admins see everything already.
const [owner] = await api('GET', '/policies?filter[name][_eq]=Owner&fields=id');
if (!owner) throw new Error('No Owner policy; run setup.mjs first');
const have = await api('GET', `/permissions?filter[policy][_eq]=${owner.id}&fields=id,collection,action&limit=-1`);
const want = [
  { collection: 'directus_dashboards', action: 'read', fields: ['*'] },
  { collection: 'directus_panels', action: 'read', fields: ['*'] },
  { collection: 'directus_activity', action: 'read', fields: ['id', 'action', 'user', 'timestamp', 'collection', 'item'] },
];
for (const p of want) {
  const existing = have.find((h) => h.collection === p.collection && h.action === p.action);
  if (existing) await api('PATCH', `/permissions/${existing.id}`, { fields: p.fields, permissions: {} });
  else await api('POST', '/permissions', { policy: owner.id, ...p, permissions: {} });
}
console.log('Owners can view it');
