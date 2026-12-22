// Gives the booking page its own "Scam warning" field, shown in a box above the artists.
// Only schema, never content, and safe to run again. setup.mjs runs it after building the
// schema. Owners can already edit every field on pages, so no permissions change.
// Run from the repo root: node directus/add-book-warning.mjs
// (DIRECTUS_API and DIRECTUS_ENV_FILE point it at the server; see directus/README.md.)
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

const FIELD = 'warning';
const fields = await api('GET', '/fields/pages');
if (!fields.some((f) => f.field === FIELD)) {
  await api('POST', '/fields/pages', {
    field: FIELD,
    type: 'text',
    schema: {},
    meta: {
      interface: 'input-rich-text-md',
      options: { toolbar: ['bold', 'link'] },
      width: 'full',
      note: 'Shown in its own box above the artists, under the heading "Watch out for fake accounts". Leave empty to hide the box.',
      conditions: [{ name: 'Only on book', rule: { slug: { _nin: ['book'] } }, hidden: true }],
      translations: [{ language: 'en-US', translation: 'Scam warning' }],
    },
  });
  console.log(`added pages.${FIELD}`);

  // Put it right after the intro on the form
  const order = (await api('GET', '/fields/pages'))
    .filter((f) => f.meta)
    .sort((a, b) => (a.meta.sort ?? 999) - (b.meta.sort ?? 999))
    .map((f) => f.field)
    .filter((f) => f !== FIELD);
  order.splice(order.indexOf('intro') + 1, 0, FIELD);
  await api('PATCH', '/fields/pages', order.map((field, i) => ({ field, meta: { sort: i + 1 } })));
}
console.log('Booking page warning ready');
