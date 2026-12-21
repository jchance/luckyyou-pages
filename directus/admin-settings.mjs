// Admin panel settings for the Lucky You Directus: save-time checks, preview links, list
// views, where artists land, and Lucky You branding. Only settings, never content, so it's
// safe to run again on a Directus that's in use. setup.mjs runs it at the end of a rebuild.
// Run from the repo root: node directus/admin-settings.mjs
// (DIRECTUS_API and DIRECTUS_ENV_FILE point it at a throwaway copy for testing.)
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

const ROOT = new URL('..', import.meta.url).pathname;
const API = process.env.DIRECTUS_API ?? 'http://localhost:8055';
// The local site, for the preview pane next to the form
const SITE = process.env.SITE_URL ?? 'http://localhost:4321';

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
    headers: { Authorization: `Bearer ${token}`, ...(body instanceof FormData ? {} : { 'Content-Type': 'application/json' }) },
    body: body instanceof FormData ? body : body && JSON.stringify(body),
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`${method} ${path} -> ${res.status} ${text}`);
  return text ? JSON.parse(text).data : null;
}

// ---------- 1. Catch bad values when saving ----------
// The same rules the site's schema enforces, so a mistake shows on the field with a plain
// message instead of breaking the site. Empty is always fine. (Social account links are a list,
// which field rules can't check item by item; the luckyyou-guard extension checks those.)
const LINK = '^https?://[^\\s/]+\\.[^\\s]+$';
const SLUG = '^[a-z0-9]+(-[a-z0-9]+)*$';
const rules = [
  ['artists', 'booking_url', LINK, 'Use the full link, starting with https:// (like https://venue.ink/@yourname).'],
  ['artists', 'slug', SLUG, 'Use lowercase letters and numbers, with dashes instead of spaces (like kyleigh or flash-friday).'],
  ['events', 'slug', SLUG, 'Use lowercase letters and numbers, with dashes instead of spaces (like flash-friday).'],
  ['events', 'link', LINK, 'Use the full link, starting with https://.'],
  ['shop_info', 'instagram', LINK, 'Use the full link, starting with https://.'],
  ['shop_info', 'facebook', LINK, 'Use the full link, starting with https://.'],
  ['shop_info', 'tiktok', LINK, 'Use the full link, starting with https://.'],
  ['shop_info', 'review_url', LINK, 'Use the full link, starting with https://.'],
  ['shop_info', 'map_location', '^-?\\d+(\\.\\d+)?,\\s*-?\\d+(\\.\\d+)?$', 'Use latitude and longitude separated by a comma, like 33.2486822, -84.2707938.'],
];
for (const [collection, field, regex, message] of rules) {
  await api('PATCH', `/fields/${collection}/${field}`, {
    meta: { validation: { _or: [{ [field]: { _null: true } }, { [field]: { _empty: true } }, { [field]: { _regex: regex } }] }, validation_message: message },
  });
}
console.log(`save-time checks on ${rules.length} fields`);

// Pages have no Draft status: the site's menu and links always need them, so a draft page
// would break. (Earlier versions of setup.mjs added one; it only ever held "published".)
const pageFields = await api('GET', '/fields/pages');
if (pageFields.some((f) => f.field === 'status')) {
  await api('DELETE', '/fields/pages/status');
  console.log('removed the Draft/Published status from pages');
}
await api('PATCH', '/collections/pages', {
  meta: { note: 'The text and photos on the site\'s main pages. Each page only shows the fields it uses. Changes go live when you save.' },
});

// On your own profile, hide the fields you can't change anyway (the page address and which
// login edits it). Mostly for artists on their phones; owners still see them on everyone else's.
for (const field of ['slug', 'owner']) {
  await api('PATCH', `/fields/artists/${field}`, {
    meta: { conditions: [{ name: 'Hide on your own profile', rule: { owner: { _eq: '$CURRENT_USER' } }, hidden: true }] },
  });
}

// ---------- 2. Preview pane while editing ----------
// The page on the local site, shown beside the form. ?preview marks it so drafts show too.
await api('PATCH', '/collections/artists', { meta: { preview_url: `${SITE}/artists/{{slug}}/?preview` } });
await api('PATCH', '/collections/events', { meta: { preview_url: `${SITE}/events/{{slug}}/?preview` } });
// Pages live at different addresses (home is /), so the dev server redirects these
await api('PATCH', '/collections/pages', { meta: { preview_url: `${SITE}/_preview/pages/{{slug}}` } });
console.log('preview links set');

// ---------- 3. List views, and artists seeing only their own profile ----------
const roles = await api('GET', '/roles?fields=id,name');
const artistRole = roles.find((r) => r.name === 'Artist')?.id;
const presets = [
  {
    role: null,
    collection: 'artists',
    layout: 'cards',
    layout_query: { cards: { sort: ['sort'], limit: 25 } },
    layout_options: { cards: { icon: 'brush', title: '{{name}}', subtitle: '{{role}}', imageSource: 'photo', imageFit: 'crop', size: 4 } },
  },
  {
    role: artistRole,
    collection: 'artists',
    layout: 'cards',
    layout_query: { cards: { sort: ['sort'], limit: 25 } },
    layout_options: { cards: { icon: 'brush', title: '{{name}}', subtitle: '{{role}}', imageSource: 'photo', imageFit: 'crop', size: 4 } },
    filter: { owner: { _eq: '$CURRENT_USER' } },
  },
  {
    // Cards rather than a table: a table's date and status columns run off a phone screen
    role: null,
    collection: 'events',
    layout: 'cards',
    layout_query: { cards: { sort: ['-start'], limit: 25 } },
    layout_options: { cards: { icon: 'event', title: '{{title}}', subtitle: '{{status}} {{start}}', imageSource: 'image', imageFit: 'crop', size: 4 } },
  },
  {
    role: null,
    collection: 'pages',
    layout: 'tabular',
    layout_query: { tabular: { fields: ['title', 'heading'], sort: ['sort'], limit: 25 } },
    layout_options: { tabular: { widths: { title: 260, heading: 420 } } },
  },
];
const existingPresets = await api('GET', '/presets?filter[user][_null]=true&filter[bookmark][_null]=true&fields=id,collection,role&limit=-1');
for (const p of presets) {
  const old = existingPresets.find((e) => e.collection === p.collection && (e.role ?? null) === (p.role ?? null));
  if (old) await api('PATCH', `/presets/${old.id}`, p);
  else await api('POST', '/presets', { ...p, user: null, bookmark: null });
}
console.log('list views set');

// ---------- 4. Artists land on their own profile ----------
// Directus opens wherever a login last was, so point artists who haven't used it yet at their
// profile. The luckyyou-guard extension does the same when an owner links a new artist's login.
const artistProfiles = await api('GET', '/items/artists?fields=id,owner.id,owner.last_page,owner.role&limit=-1');
let landed = 0;
for (const a of artistProfiles) {
  if (a.owner && a.owner.role === artistRole && !a.owner.last_page) {
    await api('PATCH', `/users/${a.owner.id}`, { last_page: `/content/artists/${a.id}` });
    landed++;
  }
}
console.log(`artists landing on their profile: ${landed} set`);

// ---------- 5. Lucky You branding ----------
async function brandFile(title, filename, type, contents) {
  const [found] = await api('GET', `/files?filter[title][_eq]=${encodeURIComponent(title)}&fields=id&limit=1`);
  if (found) return found.id;
  let [folder] = await api('GET', '/folders?filter[name][_eq]=Admin%20panel&fields=id&limit=1');
  folder ??= await api('POST', '/folders', { name: 'Admin panel' });
  const form = new FormData();
  form.append('title', title);
  form.append('folder', folder.id);
  form.append('file', new Blob([contents], { type }), filename);
  return (await api('POST', '/files', form)).id;
}
// Directus uses the project color for every button, chip and highlight, with white text on
// it. The sign's gold (#c9a44c) is too light for white text, so this is a darker antique gold:
// white text on it is 4.8:1, and it stands out 3.9:1 against Directus's dark background.
const ACCENT = '#8c6d2c';
// Buttons only: the sign's gold, with Directus's dark button text on it (8:1)
const BUTTON = '#c9a44c';
const BUTTON_HOVER = '#d8b766';
// The clover from the site, in the sign's bone white, on the gold logo tile
const clover = (await readFile(join(ROOT, 'public/images/site/clover.svg'), 'utf8')).replaceAll('currentColor', '#ece2cc');
const logo = await brandFile('Lucky You clover, light (admin logo)', 'lucky-you-clover-light.svg', 'image/svg+xml', clover);
// The site's own app icon, for "Add to Home Screen" on phones (see the sign-in link button extension)
await brandFile('Lucky You app icon', 'lucky-you-app-icon.png', 'image/png', await readFile(join(ROOT, 'public/apple-touch-icon.png')));
const background = await brandFile('Shop sign (sign-in page)', 'shop-sign.jpg', 'image/jpeg', await readFile(join(ROOT, 'public/images/site/shop-sign.jpg')));
await api('PATCH', '/settings', {
  project_name: 'Lucky You',
  project_descriptor: 'Tattoo Emporium',
  project_color: ACCENT,
  project_logo: logo,
  // The shop sign photo already says Lucky You; lettering on top of it clashes
  public_foreground: null,
  public_background: background,
  public_note: 'Sign in to update your profile, events and the shop\'s pages.',
  default_appearance: 'dark',
  // Primary buttons (Save, "Add days") in the antique gold looked disabled at a glance, so
  // buttons alone use the sign's brighter gold. Directus colors a button with the accent only
  // when the button has no color of its own, so secondary, danger, success and disabled
  // buttons are unchanged, and so is the accent everywhere else.
  custom_css: `/* Lucky You: brighter primary buttons (set by directus/admin-settings.mjs) */
.v-button .button, .v-button .split-menu-button {
  --theme--primary: ${BUTTON};
  --theme--primary-accent: ${BUTTON_HOVER};
}`,
});
console.log('branding set');
