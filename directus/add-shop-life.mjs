// Gives the shop page a second photo list, "Shop life" (conventions, guest spots, events, the
// crew), next to its "Inside the shop" photos (the page's usual gallery field).
// Only schema and permissions, never content, and safe to run again: each step is skipped
// when it's already there. setup.mjs runs it after building the schema.
// Run from the repo root: node directus/add-shop-life.mjs
// (DIRECTUS_API and DIRECTUS_ENV_FILE point it at another Directus, like the server's through
// an SSH port forward.)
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

const JUNCTION = 'pages_life_files';
const FIELD = 'life_gallery';
const onShopOnly = [{ name: 'Only on shop', rule: { slug: { _nin: ['shop'] } }, hidden: true }];

// ---------- the hidden table that links the shop page to its Shop life photos ----------
const collections = await api('GET', '/collections?fields=collection');
if (!collections.some((c) => c.collection === JUNCTION)) {
  await api('POST', '/collections', {
    collection: JUNCTION,
    meta: { hidden: true, icon: 'import_export' },
    schema: {},
    fields: [
      { field: 'id', type: 'integer', meta: { hidden: true, readonly: true }, schema: { is_primary_key: true, has_auto_increment: true } },
      { field: 'pages_id', type: 'string', meta: { hidden: true }, schema: {} },
      { field: 'directus_files_id', type: 'uuid', meta: { hidden: true }, schema: {} },
      { field: 'sort', type: 'integer', meta: { hidden: true }, schema: {} },
    ],
  });
  await api('POST', '/relations', {
    collection: JUNCTION,
    field: 'directus_files_id',
    related_collection: 'directus_files',
    meta: { junction_field: 'pages_id', sort_field: 'sort' },
    schema: { on_delete: 'SET NULL' },
  });
  await api('POST', '/relations', {
    collection: JUNCTION,
    field: 'pages_id',
    related_collection: 'pages',
    meta: { one_field: FIELD, junction_field: 'directus_files_id', sort_field: 'sort' },
    schema: { on_delete: 'CASCADE' },
  });
  console.log(`made ${JUNCTION}`);
}

// ---------- the field editors see on the shop page ----------
const fields = await api('GET', '/fields/pages');
if (!fields.some((f) => f.field === FIELD)) {
  await api('POST', '/fields/pages', {
    field: FIELD,
    type: 'alias',
    meta: {
      interface: 'files',
      special: ['files'],
      width: 'full',
      note: 'Conventions, guest spots, events and the crew. Shown under the inside-the-shop photos. Drag to change the order.',
      conditions: onShopOnly,
      translations: [{ language: 'en-US', translation: 'Shop life photos' }],
    },
  });
  console.log(`added pages.${FIELD}`);
}

// Say what the usual gallery is on the shop page, and put Shop life right after it
const gallery = fields.find((f) => f.field === 'gallery');
await api('PATCH', '/fields/pages/gallery', {
  meta: {
    note: 'The photos shown on this page. On the shop page, these are the inside-the-shop photos. Drag to change the order.',
    translations: [{ language: 'en-US', translation: 'Photos' }],
  },
});
const order = (await api('GET', '/fields/pages'))
  .filter((f) => f.meta)
  .sort((a, b) => (a.meta.sort ?? 999) - (b.meta.sort ?? 999))
  .map((f) => f.field)
  .filter((f) => f !== FIELD);
order.splice(order.indexOf('gallery') + 1, 0, FIELD);
await api('PATCH', '/fields/pages', order.map((field, i) => ({ field, meta: { sort: i + 1 } })));
if (!gallery) console.warn('No pages.gallery field found; Shop life went to the end of the form.');

// ---------- who can see and change the new photo list ----------
// Same as the shop page's usual photos: owners edit them, artists and the website read them.
const policies = await api('GET', '/policies?fields=id,name&limit=-1');
const policy = (name) => policies.find((p) => p.name === name)?.id;
const want = [
  ...['create', 'read', 'update', 'delete'].map((action) => ['Owner', action]),
  ['Artist', 'read'],
  ['Website', 'read'],
];
const have = await api('GET', `/permissions?filter[collection][_eq]=${JUNCTION}&fields=policy,action&limit=-1`);
for (const [name, action] of want) {
  const id = policy(name);
  if (!id) {
    console.warn(`No ${name} policy; skipped its ${action} permission`);
    continue;
  }
  if (have.some((p) => p.policy === id && p.action === action)) continue;
  await api('POST', '/permissions', { policy: id, collection: JUNCTION, action, fields: ['*'], permissions: null, validation: null });
}
console.log('Shop life photos ready');
