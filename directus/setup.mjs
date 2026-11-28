// Builds the Lucky You schema, roles and test logins in a fresh local Directus,
// then imports the artists, events and shop info from src/content.
// Run from the repo root: node directus/setup.mjs
// Start over with: cd directus && docker compose down && rm -rf database/* uploads/* && docker compose up -d
import { readFile, readdir } from 'node:fs/promises';
import { join, basename } from 'node:path';
import { parse } from 'yaml';

const ROOT = new URL('..', import.meta.url).pathname;
const API = 'http://localhost:8055';

// Read directus/.env (KEY=value lines)
const env = Object.fromEntries(
  (await readFile(join(ROOT, 'directus/.env'), 'utf8'))
    .split('\n')
    .filter((l) => /^[A-Z_]+=/.test(l))
    .map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1)]),
);

let token;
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

const login = await fetch(API + '/auth/login', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ email: env.ADMIN_EMAIL, password: env.ADMIN_PASSWORD }),
}).then((r) => r.json());
token = login.data.access_token;

const existing = await api('GET', '/collections');
if (existing.some((c) => c.collection === 'artists')) {
  console.error('Schema already exists. Reset the database first (see the comment at the top of this file).');
  process.exit(1);
}

// ---------- field helpers ----------
const id = { field: 'id', type: 'integer', meta: { hidden: true, readonly: true }, schema: { is_primary_key: true, has_auto_increment: true } };
const text = (field, opts = {}) => ({
  field,
  type: 'string',
  meta: { interface: 'input', width: opts.width ?? 'full', note: opts.note, required: opts.required },
  schema: { default_value: opts.default ?? null, is_unique: opts.unique ?? false },
});
const long = (field, note) => ({ field, type: 'text', meta: { interface: 'input-multiline', note }, schema: {} });
const markdown = (field, note) => ({ field, type: 'text', meta: { interface: 'input-rich-text-md', note }, schema: {} });
const tags = (field, note) => ({ field, type: 'json', meta: { interface: 'tags', special: ['cast-json'], note }, schema: {} });
const image = (field, note, width = 'half') => ({ field, type: 'uuid', meta: { interface: 'file-image', special: ['file'], note, width }, schema: {} });
const fileRelation = (collection, field) => ({ collection, field, related_collection: 'directus_files', schema: { on_delete: 'SET NULL' } });

// ---------- collections ----------
await api('POST', '/collections', {
  collection: 'artists',
  meta: { icon: 'brush', sort_field: 'sort', display_template: '{{name}}', note: 'One entry per artist. Artists can edit only their own.' },
  schema: {},
  fields: [
    id,
    { field: 'sort', type: 'integer', meta: { hidden: true }, schema: {} },
    text('name', { required: true, width: 'half' }),
    text('short_name', { width: 'half', note: 'Used on buttons, like "Book with Sam"' }),
    text('slug', { unique: true, width: 'half', note: 'Page address: /artists/<slug>/' }),
    text('role', { default: 'Tattoo Artist', width: 'half' }),
    tags('styles', 'Tattoo styles, like Neotraditional'),
    image('photo', 'Square-ish photo for lists'),
    image('portrait', 'Optional taller photo for the profile page'),
    markdown('bio'),
    text('booking_url', { note: 'Your venue.ink page' }),
    { field: 'has_flash', type: 'boolean', meta: { interface: 'boolean', special: ['cast-boolean'], width: 'half', options: { label: 'Has a flash page on venue.ink' } }, schema: { default_value: false } },
    tags('links', 'Full links to your official social accounts'),
    { field: 'gallery', type: 'alias', meta: { interface: 'files', special: ['files'], note: 'Your work. Drag to reorder.' } },
    {
      field: 'owner',
      type: 'uuid',
      meta: { interface: 'select-dropdown-m2o', special: ['m2o'], width: 'half', note: 'The login that can edit this profile', options: { template: '{{first_name}} {{last_name}}' } },
      schema: {},
    },
  ],
});
await api('POST', '/relations', fileRelation('artists', 'photo'));
await api('POST', '/relations', fileRelation('artists', 'portrait'));
await api('POST', '/relations', { collection: 'artists', field: 'owner', related_collection: 'directus_users', schema: { on_delete: 'SET NULL' } });

// Gallery: a many-to-many between artists and files, through a hidden junction table
await api('POST', '/collections', {
  collection: 'artists_files',
  meta: { hidden: true, icon: 'import_export' },
  schema: {},
  fields: [
    id,
    { field: 'artists_id', type: 'integer', meta: { hidden: true }, schema: {} },
    { field: 'directus_files_id', type: 'uuid', meta: { hidden: true }, schema: {} },
    { field: 'sort', type: 'integer', meta: { hidden: true }, schema: {} },
  ],
});
await api('POST', '/relations', {
  collection: 'artists_files',
  field: 'directus_files_id',
  related_collection: 'directus_files',
  meta: { junction_field: 'artists_id', sort_field: 'sort' },
  schema: { on_delete: 'SET NULL' },
});
await api('POST', '/relations', {
  collection: 'artists_files',
  field: 'artists_id',
  related_collection: 'artists',
  meta: { one_field: 'gallery', junction_field: 'directus_files_id', sort_field: 'sort' },
  schema: { on_delete: 'CASCADE' },
});

await api('POST', '/collections', {
  collection: 'events',
  meta: { icon: 'event', display_template: '{{title}}', sort_field: null },
  schema: {},
  fields: [
    id,
    text('title', { required: true }),
    text('slug', { unique: true, width: 'half' }),
    text('location', { width: 'half', note: 'Leave blank for the shop' }),
    { field: 'start', type: 'dateTime', meta: { interface: 'datetime', width: 'half', required: true, note: 'Eastern time' }, schema: {} },
    { field: 'end', type: 'dateTime', meta: { interface: 'datetime', width: 'half', note: 'Optional' }, schema: {} },
    long('summary'),
    markdown('body'),
    image('image', 'Flyer'),
    text('image_alt', { width: 'half', note: 'Describe the flyer for screen readers' }),
    text('link', { width: 'half' }),
    text('link_label', { width: 'half' }),
  ],
});
await api('POST', '/relations', fileRelation('events', 'image'));

await api('POST', '/collections', {
  collection: 'shop_info',
  meta: { icon: 'storefront', singleton: true, note: 'Address, hours and contact details' },
  schema: {},
  fields: [
    id,
    text('name'),
    text('address_line1', { width: 'half' }),
    text('address_line2', { width: 'half' }),
    text('phone', { width: 'half' }),
    text('email', { width: 'half' }),
    {
      field: 'hours',
      type: 'json',
      meta: {
        interface: 'list',
        special: ['cast-json'],
        options: {
          template: '{{days}}: {{time}}',
          fields: [
            { field: 'days', name: 'Days', type: 'string', meta: { field: 'days', interface: 'input', width: 'half' } },
            { field: 'time', name: 'Time', type: 'string', meta: { field: 'time', interface: 'input', width: 'half' } },
          ],
        },
      },
      schema: {},
    },
    text('review_url'),
    text('map_query'),
    text('instagram', { width: 'half' }),
    text('facebook', { width: 'half' }),
  ],
});

// ---------- roles and permissions ----------
async function policy(name, icon, description, perms) {
  const p = await api('POST', '/policies', { name, icon, description, app_access: true, admin_access: false });
  for (const [collection, action, extra = {}] of perms) {
    await api('POST', '/permissions', { policy: p.id, collection, action, fields: ['*'], permissions: null, validation: null, ...extra });
  }
  const role = await api('POST', '/roles', { name, icon, description });
  await api('POST', '/access', { role: role.id, policy: p.id });
  return role;
}

const crud = (c) => ['create', 'read', 'update', 'delete'].map((a) => [c, a]);
const userNames = ['directus_users', 'read', { fields: ['id', 'first_name', 'last_name', 'email'] }];

const ownerRole = await policy('Owner', 'star', 'Shop owners: edit everything', [
  ...crud('artists'),
  ...crud('artists_files'),
  ...crud('events'),
  ['shop_info', 'read'],
  ['shop_info', 'update'],
  ...crud('directus_files'),
  // Owners can see which role each login has (to confirm an artist is an Artist)
  ['directus_users', 'read', { fields: ['id', 'first_name', 'last_name', 'email', 'role'] }],
  ['directus_roles', 'read', { fields: ['id', 'name', 'icon', 'description'] }],
]);

const mine = { owner: { _eq: '$CURRENT_USER' } };
const artistRole = await policy('Artist', 'brush', 'Artists: edit only their own profile', [
  ['artists', 'read'],
  // Own profile only, and not the fields that control access or page order
  ['artists', 'update', { permissions: mine, fields: ['name', 'short_name', 'role', 'styles', 'photo', 'portrait', 'bio', 'booking_url', 'has_flash', 'links', 'gallery'] }],
  ['artists_files', 'read'],
  ['artists_files', 'create'],
  ['artists_files', 'update', { permissions: { artists_id: mine } }],
  ['artists_files', 'delete', { permissions: { artists_id: mine } }],
  ['events', 'read'],
  ['shop_info', 'read'],
  ['directus_files', 'read'],
  ['directus_files', 'create'],
  ['directus_files', 'update', { permissions: { uploaded_by: { _eq: '$CURRENT_USER' } } }],
  userNames,
]);

// ---------- import content ----------
const frontmatter = (src) => {
  const [, fm, body] = src.match(/^---\n([\s\S]*?)\n---\n?([\s\S]*)$/);
  return { data: parse(fm), body: body.trim() };
};

const folders = {};
async function folder(name) {
  folders[name] ??= (await api('POST', '/folders', { name })).id;
  return folders[name];
}
const uploaded = new Map();
async function upload(sitePath, folderName) {
  if (!sitePath) return null;
  if (uploaded.has(sitePath)) return uploaded.get(sitePath);
  const buf = await readFile(join(ROOT, 'public', sitePath));
  const form = new FormData();
  form.append('folder', await folder(folderName));
  const type = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', gif: 'image/gif', svg: 'image/svg+xml' }[sitePath.split('.').pop().toLowerCase()];
  form.append('file', new Blob([buf], { type }), basename(sitePath));
  const file = await api('POST', '/files', form);
  uploaded.set(sitePath, file.id);
  return file.id;
}

const users = {};
for (const f of (await readdir(join(ROOT, 'src/content/artists'))).filter((f) => f.endsWith('.md'))) {
  const slug = f.replace(/\.md$/, '');
  const { data: a, body } = frontmatter(await readFile(join(ROOT, 'src/content/artists', f), 'utf8'));
  const key = slug.toUpperCase();
  const [first_name, ...rest] = a.name.split(' ');
  const isOwner = /owner/i.test(a.role);
  const user = await api('POST', '/users', {
    email: env[`${key}_EMAIL`],
    password: env[`${key}_PASSWORD`],
    first_name,
    last_name: rest.join(' '),
    role: isOwner ? ownerRole.id : artistRole.id,
  });
  users[slug] = user.id;

  const gallery = [];
  for (const g of a.gallery ?? []) gallery.push(await upload(g, a.short_name ?? first_name));
  await api('POST', '/items/artists', {
    sort: a.order,
    name: a.name,
    short_name: a.short_name,
    slug,
    role: a.role,
    styles: a.styles ?? [],
    photo: await upload(a.photo, a.short_name ?? first_name),
    portrait: await upload(a.portrait, a.short_name ?? first_name),
    bio: body,
    booking_url: a.booking_url ?? null,
    has_flash: Boolean(a.has_flash),
    links: a.links ?? [],
    owner: user.id,
    gallery: { create: gallery.map((fileId, i) => ({ directus_files_id: fileId, sort: i + 1 })), update: [], delete: [] },
  });
  console.log(`artist ${a.name}: ${isOwner ? 'Owner' : 'Artist'} login, ${gallery.length} gallery images`);
}

for (const f of (await readdir(join(ROOT, 'src/content/events'))).filter((f) => f.endsWith('.md'))) {
  const { data: e, body } = frontmatter(await readFile(join(ROOT, 'src/content/events', f), 'utf8'));
  await api('POST', '/items/events', {
    title: e.title,
    slug: f.replace(/\.md$/, ''),
    start: e.start,
    end: e.end || null,
    summary: e.summary ?? null,
    body,
    image: await upload(e.image, 'Events'),
    image_alt: e.image_alt ?? null,
    location: e.location ?? null,
    link: e.link ?? null,
    link_label: e.link_label ?? null,
  });
  console.log(`event ${e.title}`);
}

const site = parse(await readFile(join(ROOT, 'src/content/settings/site.yml'), 'utf8'));
await api('PATCH', '/items/shop_info', {
  name: site.name,
  address_line1: site.address_line1,
  address_line2: site.address_line2,
  phone: site.phone,
  email: site.email,
  hours: site.hours,
  review_url: site.review_url,
  map_query: site.map_query,
  instagram: site.instagram ?? null,
  facebook: site.facebook ?? null,
});
console.log('shop info imported');
