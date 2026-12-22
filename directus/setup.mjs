// Builds the Lucky You schema, roles and test logins in a fresh local Directus,
// then imports the artists, events, pages and shop info from src/content.
// Run from the repo root: node directus/setup.mjs
// Start over:
//   docker compose -f directus/docker-compose.yml down
//   rm directus/database/data.db && find directus/uploads -type f -delete
//   docker compose -f directus/docker-compose.yml up -d && node directus/setup.mjs
import { readFile, readdir, writeFile } from 'node:fs/promises';
import { randomBytes } from 'node:crypto';
import { join, basename } from 'node:path';
import { parse } from 'yaml';

const ROOT = new URL('..', import.meta.url).pathname;
// DIRECTUS_API and DIRECTUS_ENV_FILE point this at a throwaway copy for testing
const API = process.env.DIRECTUS_API ?? 'http://localhost:8055';
const isMain = API === 'http://localhost:8055';

const envFile = process.env.DIRECTUS_ENV_FILE ?? join(ROOT, 'directus/.env');
const env = Object.fromEntries(
  (await readFile(envFile, 'utf8'))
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
// Every field gets a plain-language label and note: the editors aren't technical.
const meta = (o) => ({
  interface: o.interface,
  special: o.special,
  options: o.options,
  width: o.width ?? 'full',
  note: o.note,
  required: o.required ?? false,
  readonly: o.readonly ?? false,
  hidden: o.hidden ?? false,
  conditions: o.conditions,
  display: o.display,
  display_options: o.display_options,
  translations: o.label ? [{ language: 'en-US', translation: o.label }] : undefined,
});
const id = { field: 'id', type: 'integer', meta: { hidden: true, readonly: true }, schema: { is_primary_key: true, has_auto_increment: true } };
const text = (field, o = {}) => ({
  field,
  type: 'string',
  meta: meta({ interface: 'input', options: o.placeholder ? { placeholder: o.placeholder } : undefined, ...o }),
  schema: { default_value: o.default ?? null, is_unique: o.unique ?? false },
});
const long = (field, o = {}) => ({ field, type: 'text', meta: meta({ interface: 'input-multiline', ...o }), schema: {} });
const markdown = (field, o = {}) => ({
  field,
  type: 'text',
  meta: meta({ interface: 'input-rich-text-md', options: { toolbar: ['bold', 'italic', 'heading', 'bullist', 'numlist', 'link'] }, ...o }),
  schema: {},
});
const tags = (field, o = {}) => ({ field, type: 'json', meta: meta({ interface: 'tags', special: ['cast-json'], ...o }), schema: {} });
const image = (field, o = {}) => ({ field, type: 'uuid', meta: meta({ interface: 'file-image', special: ['file'], width: 'half', ...o }), schema: {} });
const files = (field, o = {}) => ({ field, type: 'alias', meta: meta({ interface: 'files', special: ['files'], ...o }) });
const toggle = (field, o = {}) => ({
  field,
  type: 'boolean',
  meta: meta({ interface: 'boolean', special: ['cast-boolean'], width: 'half', options: { label: o.toggleLabel }, ...o }),
  schema: { default_value: o.default ?? false },
});
const status = (what) => ({
  field: 'status',
  type: 'string',
  meta: meta({
    interface: 'select-dropdown',
    width: 'half',
    label: 'Status',
    note: `Draft keeps this ${what} off the website while you work on it. Switch to Published when it's ready for people to see.`,
    options: {
      choices: [
        { text: 'Published (on the website)', value: 'published' },
        { text: 'Draft (hidden from the website)', value: 'draft' },
      ],
    },
    display: 'labels',
    display_options: {
      choices: [
        { text: 'Published', value: 'published', foreground: '#ffffff', background: '#2f7d32' },
        { text: 'Draft', value: 'draft', foreground: '#ffffff', background: '#6b6b6b' },
      ],
    },
  }),
  schema: { default_value: 'draft', is_nullable: false },
});
const fileRelation = (collection, field) => ({ collection, field, related_collection: 'directus_files', schema: { on_delete: 'SET NULL' } });

// A hidden many-to-many table between a collection and files, for galleries
async function galleryJunction(collection, field, keyType = 'integer') {
  const junction = `${collection}_files`;
  await api('POST', '/collections', {
    collection: junction,
    meta: { hidden: true, icon: 'import_export' },
    schema: {},
    fields: [
      id,
      { field: `${collection}_id`, type: keyType, meta: { hidden: true }, schema: {} },
      { field: 'directus_files_id', type: 'uuid', meta: { hidden: true }, schema: {} },
      { field: 'sort', type: 'integer', meta: { hidden: true }, schema: {} },
    ],
  });
  await api('POST', '/relations', {
    collection: junction,
    field: 'directus_files_id',
    related_collection: 'directus_files',
    meta: { junction_field: `${collection}_id`, sort_field: 'sort' },
    schema: { on_delete: 'SET NULL' },
  });
  await api('POST', '/relations', {
    collection: junction,
    field: `${collection}_id`,
    related_collection: collection,
    meta: { one_field: field, junction_field: 'directus_files_id', sort_field: 'sort' },
    schema: { on_delete: 'CASCADE' },
  });
}

// ---------- artists ----------
await api('POST', '/collections', {
  collection: 'artists',
  meta: {
    icon: 'brush',
    sort_field: 'sort',
    display_template: '{{name}}',
    note: 'One profile per artist. Each artist can edit only their own; owners can edit all of them.',
    translations: [{ language: 'en-US', translation: 'Artists', singular: 'Artist', plural: 'Artists' }],
  },
  schema: {},
  fields: [
    id,
    { field: 'sort', type: 'integer', meta: { hidden: true }, schema: {} },
    status('profile'),
    text('slug', {
      unique: true,
      width: 'half',
      label: 'Page address',
      note: 'The end of this artist\'s page address, like "sam" for /artists/sam/. Lowercase, no spaces. Changing it breaks old links.',
      required: true,
    }),
    text('name', { required: true, width: 'half', label: 'Full name', note: 'Shown as the big heading on the profile page.' }),
    text('short_name', {
      width: 'half',
      label: 'First name or nickname',
      note: 'Used in buttons and menus, like "Book with Sam".',
      required: true,
    }),
    text('role', {
      default: 'Tattoo Artist',
      width: 'half',
      label: 'Title',
      note: 'Shown under the name, like "Tattoo Artist" or "Owner / Tattoo Artist".',
    }),
    tags('styles', {
      label: 'Tattoo styles',
      note: 'Type a style and press Enter, like Neotraditional or Blackwork. These show on the profile and the artists page.',
    }),
    image('photo', {
      label: 'Main photo',
      note: 'A photo of you. Used on the home page, the artists page and menus, so a clear face shot works best.',
      required: true,
    }),
    image('portrait', {
      label: 'Profile page photo (optional)',
      note: 'A taller photo for the top of your own page. Leave empty to use the main photo.',
    }),
    markdown('bio', {
      label: 'About you',
      note: 'A few sentences about you and your work, shown on your profile page.',
    }),
    text('booking_url', {
      label: 'Booking link',
      placeholder: 'https://venue.ink/@yourname',
      note: 'Your venue.ink page (or wherever you take bookings). Every "Book" button on your page goes here.',
    }),
    toggle('has_flash', {
      label: 'Flash',
      toggleLabel: 'I have flash on venue.ink',
      note: 'Turn on to add a "Browse my flash" button that opens the flash page of your venue.ink account.',
    }),
    tags('links', {
      label: 'Official social accounts',
      note: 'Paste the full link to each of your accounts (Instagram, TikTok and so on) and press Enter. These are listed as your only real accounts, to warn people about impersonators.',
    }),
    files('gallery', {
      label: 'Your work',
      note: 'Photos of your tattoos for your page. Upload new ones or pick from the library, and drag to change the order. The first ones show first.',
    }),
    {
      field: 'owner',
      type: 'uuid',
      meta: meta({
        interface: 'select-dropdown-m2o',
        special: ['m2o'],
        width: 'half',
        label: 'Login that can edit this profile',
        note: 'The artist\'s own login. Only that person (and owners) can change this profile.',
        options: { template: '{{first_name}} {{last_name}}' },
      }),
      schema: {},
    },
  ],
});
await api('POST', '/relations', fileRelation('artists', 'photo'));
await api('POST', '/relations', fileRelation('artists', 'portrait'));
await api('POST', '/relations', { collection: 'artists', field: 'owner', related_collection: 'directus_users', schema: { on_delete: 'SET NULL' } });
await galleryJunction('artists', 'gallery');

// ---------- events ----------
await api('POST', '/collections', {
  collection: 'events',
  meta: {
    icon: 'event',
    display_template: '{{title}}',
    sort_field: null,
    note: 'Flash days, guest spots, parties. Past events move to "Past events" on the site by themselves.',
    translations: [{ language: 'en-US', translation: 'Events', singular: 'Event', plural: 'Events' }],
  },
  schema: {},
  fields: [
    id,
    status('event'),
    text('slug', {
      unique: true,
      width: 'half',
      label: 'Page address',
      required: true,
      note: 'The end of the event\'s page address, like "flash-friday" for /events/flash-friday/. Lowercase, dashes instead of spaces.',
    }),
    text('title', { required: true, label: 'Event name', note: 'Shown on the event card and as the page heading.' }),
    {
      field: 'start',
      type: 'dateTime',
      meta: meta({ interface: 'datetime', width: 'half', required: true, label: 'Starts', note: 'Date and time it starts, in Georgia time.' }),
      schema: {},
    },
    {
      field: 'end',
      type: 'dateTime',
      meta: meta({ interface: 'datetime', width: 'half', label: 'Ends (optional)', note: 'Leave empty if there\'s no set end time.' }),
      schema: {},
    },
    text('location', { width: 'half', label: 'Where', note: 'Leave empty if it\'s at the shop. Fill in for events somewhere else.' }),
    long('summary', { label: 'Short description', note: 'One or two sentences for the event card and link previews.' }),
    markdown('body', { label: 'Full details', note: 'Everything else people should know. Shown on the event\'s own page.' }),
    image('image', { label: 'Flyer', note: 'The event flyer. Also used as the preview image when the link is shared.' }),
    text('image_alt', {
      width: 'half',
      label: 'Describe the flyer',
      note: 'What the flyer shows, in a sentence, for people using screen readers. Like "Flyer for Friday the 13th flash, $13 tattoos".',
    }),
    text('link', { width: 'half', label: 'Button link (optional)', note: 'A link for tickets or more info, if there is one.' }),
    text('link_label', { width: 'half', label: 'Button text', note: 'What the button says, like "Get tickets". Only used with a button link.' }),
  ],
});
await api('POST', '/relations', fileRelation('events', 'image'));

// ---------- pages ----------
const onlyOn = (...slugs) => [{ name: `Only on ${slugs.join(', ')}`, rule: { slug: { _nin: slugs } }, hidden: true }];
await api('POST', '/collections', {
  collection: 'pages',
  meta: {
    icon: 'article',
    display_template: '{{title}}',
    sort_field: 'sort',
    note: 'The text and photos on the site\'s main pages. Each page only shows the fields it uses. Changes go live when you save.',
    translations: [{ language: 'en-US', translation: 'Pages', singular: 'Page', plural: 'Pages' }],
  },
  schema: {},
  fields: [
    {
      field: 'slug',
      type: 'string',
      meta: meta({ interface: 'input', readonly: true, width: 'half', label: 'Page', note: 'Which page this is. Can\'t be changed.' }),
      schema: { is_primary_key: true, length: 64 },
    },
    { field: 'sort', type: 'integer', meta: { hidden: true }, schema: {} },
    text('title', {
      required: true,
      label: 'Browser tab title',
      note: 'Shown in the browser tab and in Google results. Keep it short.',
    }),
    long('description', {
      label: 'Search and link preview description',
      note: 'One or two sentences that Google and link previews (texts, Facebook) show under the title.',
    }),
    text('heading', { label: 'Page heading', note: 'The big heading at the top of the page.' }),
    long('intro', { label: 'Intro text', note: 'The sentence or two under the heading.' }),
    text('award', {
      label: 'Award line',
      note: 'The award shown on the home page, like "Voted Griffin, GA\'s Best Tattoo Parlor 2025". Leave empty to hide it.',
      conditions: onlyOn('home'),
    }),
    image('image', {
      label: 'Page photo',
      note: 'The photo at the top of this page.',
      width: 'full',
      conditions: onlyOn('shop', 'aftercare', 'events'),
    }),
    files('gallery', {
      label: 'Photos',
      note: 'The photos shown on this page. Drag to change the order.',
      conditions: onlyOn('home', 'shop'),
    }),
    markdown('body', { label: 'Extra text', note: 'Shown when there are no upcoming events.', conditions: onlyOn('events') }),
    {
      field: 'tabs',
      type: 'json',
      meta: meta({
        interface: 'list',
        special: ['cast-json'],
        label: 'Aftercare instructions',
        note: 'Each section is one kind of aftercare (like "With Second Skin"), with numbered steps. Drag to reorder.',
        conditions: onlyOn('aftercare'),
        options: {
          template: '{{title}}',
          addLabel: 'Add a section',
          fields: [
            { field: 'title', name: 'Section name', type: 'string', meta: { field: 'title', interface: 'input', width: 'full' } },
            {
              field: 'items',
              name: 'Steps',
              type: 'json',
              meta: {
                field: 'items',
                interface: 'list',
                width: 'full',
                options: {
                  template: '{{title}}',
                  addLabel: 'Add a step',
                  fields: [
                    { field: 'title', name: 'Step name', type: 'string', meta: { field: 'title', interface: 'input', width: 'full' } },
                    {
                      field: 'answer',
                      name: 'What to do',
                      type: 'text',
                      meta: { field: 'answer', interface: 'input-rich-text-md', width: 'full', options: { toolbar: ['bold', 'italic', 'bullist', 'link'] } },
                    },
                  ],
                },
              },
            },
            { field: 'note', name: 'Note under the section (optional)', type: 'text', meta: { field: 'note', interface: 'input-multiline', width: 'full' } },
          ],
        },
      }),
      schema: {},
    },
  ],
});
await api('POST', '/relations', fileRelation('pages', 'image'));
await galleryJunction('pages', 'gallery', 'string');

// ---------- shop info ----------
await api('POST', '/collections', {
  collection: 'shop_info',
  meta: {
    icon: 'storefront',
    singleton: true,
    note: 'Address, hours and contact details, shown at the bottom of every page.',
    translations: [{ language: 'en-US', translation: 'Shop info', singular: 'Shop info', plural: 'Shop info' }],
  },
  schema: {},
  fields: [
    id,
    text('name', { label: 'Shop name', note: 'Used in page titles, the map card and link previews.' }),
    long('description', {
      label: 'Search and link preview description',
      note: 'The description Google and link previews show for the shop, when a page doesn\'t have its own.',
    }),
    text('address_line1', { width: 'half', label: 'Street address' }),
    text('address_line2', { width: 'half', label: 'City, state and ZIP' }),
    text('phone', { width: 'half', label: 'Phone', note: 'People can tap it to call.' }),
    text('email', { width: 'half', label: 'Email' }),
    {
      field: 'hours',
      type: 'json',
      meta: meta({
        interface: 'list',
        special: ['cast-json'],
        label: 'Hours',
        note: 'One row per set of days. Write "Closed" as the time for days you\'re closed.',
        options: {
          template: '{{days}}: {{time}}',
          addLabel: 'Add days',
          fields: [
            { field: 'days', name: 'Days', type: 'string', meta: { field: 'days', interface: 'input', width: 'half', options: { placeholder: 'Tuesday-Saturday' } } },
            { field: 'time', name: 'Time', type: 'string', meta: { field: 'time', interface: 'input', width: 'half', options: { placeholder: '12–7 PM' } } },
          ],
        },
      }),
      schema: {},
    },
    text('instagram', { width: 'half', label: 'Shop Instagram', note: 'Full link to the shop\'s Instagram.' }),
    text('facebook', { width: 'half', label: 'Shop Facebook', note: 'Full link to the shop\'s Facebook page.' }),
    text('tiktok', { width: 'half', label: 'Shop TikTok', note: 'Full link to the shop\'s TikTok.' }),
    text('review_url', { width: 'half', label: 'Google review link', note: 'Where the "Leave us a Google review" link goes.' }),
    text('map_query', {
      label: 'Address for directions',
      note: 'What Google Maps searches for when someone taps "Get directions". The shop name and full address works best.',
    }),
    text('map_location', {
      label: 'Map pin location',
      note: 'Latitude and longitude for the map, like "33.2486822, -84.2707938". Right-click the shop in Google Maps to copy them.',
    }),
    long('accounts_note', {
      label: 'Impersonator warning',
      note: 'Shown on each artist\'s page above their official accounts. {name} is replaced with the artist\'s name.',
    }),
    text('credit', { label: 'Footer credit', note: 'The small line at the very bottom of the site.' }),
  ],
});

// ---------- roles and permissions ----------
async function role(name, icon, description, opts = {}) {
  const p = await api('POST', '/policies', { name, icon, description, app_access: opts.app ?? true, admin_access: false });
  const r = await api('POST', '/roles', { name, icon, description });
  await api('POST', '/access', { role: r.id, policy: p.id });
  return { role: r.id, policy: p.id };
}
async function grant(policy, perms) {
  for (const [collection, action, extra = {}] of perms) {
    await api('POST', '/permissions', { policy, collection, action, fields: ['*'], permissions: null, validation: null, ...extra });
  }
}
const crud = (c) => ['create', 'read', 'update', 'delete'].map((a) => [c, a]);
const read = (...cs) => cs.map((c) => [c, 'read']);

const owner = await role('Owner', 'star', 'Shop owners: edit everything, and manage artist logins');
const artist = await role('Artist', 'brush', 'Artists: edit only their own profile');
const website = await role('Website', 'public', 'The website itself: reads published content', { app: false });

const mine = { owner: { _eq: '$CURRENT_USER' } };
const isArtistLogin = { role: { _eq: artist.role } };

await grant(owner.policy, [
  ...crud('artists'),
  ...crud('artists_files'),
  ...crud('events'),
  ['pages', 'read'],
  ['pages', 'update'],
  ...crud('pages_files'),
  ['shop_info', 'read'],
  ['shop_info', 'update'],
  ...crud('directus_files'),
  ...crud('directus_folders'),
  // Logins: see everyone and their role; create, edit and suspend Artist logins only
  ['directus_users', 'read', { fields: ['id', 'first_name', 'last_name', 'email', 'role', 'status', 'last_access', 'avatar', 'sign_in_link'] }],
  ['directus_roles', 'read', { fields: ['id', 'name', 'icon', 'description'] }],
  [
    'directus_users',
    'create',
    {
      fields: ['first_name', 'last_name', 'email', 'password', 'status', 'role'],
      validation: isArtistLogin,
      presets: { role: artist.role, status: 'active' },
    },
  ],
  ['directus_users', 'update', { permissions: isArtistLogin, fields: ['first_name', 'last_name', 'email', 'password', 'status'] }],
  // Share links: view-only links for people without a login. Each collection needs its own
  // "share" permission, plus access to the shares themselves.
  ['artists', 'share'],
  ['events', 'share'],
  ['pages', 'share'],
  ['directus_shares', 'read'],
  ['directus_shares', 'create', { validation: { _or: [{ role: { _null: true } }, { role: { _in: [owner.role, artist.role] } }] } }],
  ['directus_shares', 'update', { validation: { _or: [{ role: { _null: true } }, { role: { _in: [owner.role, artist.role] } }] } }],
  ['directus_shares', 'delete'],
]);

await grant(artist.policy, [
  ['artists', 'read'],
  // Own profile only, and not the fields that control access, order or the page address.
  // Artists publish their own changes (status), with no owner approval.
  [
    'artists',
    'update',
    {
      permissions: mine,
      fields: ['status', 'name', 'short_name', 'role', 'styles', 'photo', 'portrait', 'bio', 'booking_url', 'has_flash', 'links', 'gallery'],
    },
  ],
  // Gallery rows: the luckyyou-guard hook also stops artists adding photos to someone else's gallery
  ['artists_files', 'read'],
  ['artists_files', 'create'],
  ['artists_files', 'update', { permissions: { artists_id: mine } }],
  ['artists_files', 'delete', { permissions: { artists_id: mine } }],
  ...read('events', 'pages', 'pages_files', 'shop_info', 'directus_files', 'directus_folders'),
  ['directus_files', 'create'],
  ['directus_files', 'update', { permissions: { uploaded_by: { _eq: '$CURRENT_USER' } } }],
  ['directus_users', 'read', { fields: ['id', 'first_name', 'last_name'] }],
]);

await grant(website.policy, [
  ...read('artists', 'artists_files', 'events', 'pages', 'pages_files', 'shop_info', 'directus_files'),
  // The local dev server watches the activity log to know when to reload content
  ['directus_activity', 'read', { fields: ['id', 'collection'] }],
]);

// Images on the website load straight from Directus, so anyone can view files.
const [publicPolicy] = await api('GET', '/policies?filter[name][_eq]=$t:public_label&fields=id');
await grant(publicPolicy.id, [['directus_files', 'read']]);

// ---------- import content ----------
const frontmatter = (src) => {
  const [, fm, body] = src.match(/^---\n([\s\S]*?)\n---\n?([\s\S]*)$/);
  return { data: parse(fm), body: body.trim() };
};

const folders = {};
async function folder(name, parent) {
  const key = `${parent ?? ''}/${name}`;
  folders[key] ??= (await api('POST', '/folders', { name, parent: parent ?? null })).id;
  return folders[key];
}
const TYPES = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', gif: 'image/gif', svg: 'image/svg+xml' };
const uploaded = new Map();
async function upload(sitePath, folderId) {
  if (!sitePath) return null;
  if (uploaded.has(sitePath)) return uploaded.get(sitePath);
  const buf = await readFile(join(ROOT, 'public', sitePath));
  const form = new FormData();
  form.append('folder', folderId);
  form.append('file', new Blob([buf], { type: TYPES[sitePath.split('.').pop().toLowerCase()] }), basename(sitePath));
  const file = await api('POST', '/files', form);
  uploaded.set(sitePath, file.id);
  return file.id;
}
const galleryRows = (ids, key = 'directus_files_id') => ({ create: ids.map((fid, i) => ({ [key]: fid, sort: i + 1 })), update: [], delete: [] });

const artistsFolder = await folder('Artists');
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
    role: isOwner ? owner.role : artist.role,
  });
  const dir = await folder(a.short_name ?? first_name, artistsFolder);
  const gallery = [];
  for (const g of a.gallery ?? []) gallery.push(await upload(g, dir));
  await api('POST', '/items/artists', {
    status: 'published',
    sort: a.order,
    name: a.name,
    short_name: a.short_name,
    slug,
    role: a.role,
    styles: a.styles ?? [],
    photo: await upload(a.photo, dir),
    portrait: await upload(a.portrait, dir),
    bio: body,
    booking_url: a.booking_url ?? null,
    has_flash: Boolean(a.has_flash),
    links: [...new Set([...(a.instagram ? [a.instagram] : []), ...(a.links ?? [])])],
    owner: user.id,
    gallery: galleryRows(gallery),
  });
  console.log(`artist ${a.name}: ${isOwner ? 'Owner' : 'Artist'} login, ${gallery.length} gallery images`);
}

const eventsFolder = await folder('Events');
for (const f of (await readdir(join(ROOT, 'src/content/events'))).filter((f) => f.endsWith('.md'))) {
  const { data: e, body } = frontmatter(await readFile(join(ROOT, 'src/content/events', f), 'utf8'));
  await api('POST', '/items/events', {
    status: 'published',
    title: e.title,
    slug: f.replace(/\.md$/, ''),
    start: String(e.start),
    end: e.end ? String(e.end) : null,
    summary: e.summary ?? null,
    body,
    image: await upload(e.image, eventsFolder),
    image_alt: e.image_alt ?? null,
    location: e.location ?? null,
    link: e.link ?? null,
    link_label: e.link_label ?? null,
  });
  console.log(`event ${e.title}`);
}

const pagesFolder = await folder('Pages');
const pageOrder = ['home', 'shop', 'aftercare', 'events', 'book'];
for (const slug of pageOrder) {
  const { data: p, body } = frontmatter(await readFile(join(ROOT, 'src/content/pages', `${slug}.md`), 'utf8'));
  const gallery = [];
  for (const g of p.gallery ?? []) gallery.push(await upload(g, pagesFolder));
  await api('POST', '/items/pages', {
    slug,
    sort: pageOrder.indexOf(slug) + 1,
    title: p.title,
    description: p.description ?? null,
    heading: p.heading ?? null,
    intro: p.intro ?? null,
    award: p.award ?? null,
    image: await upload(p.image, pagesFolder),
    body: body || null,
    tabs: p.tabs ?? null,
    gallery: galleryRows(gallery),
  });
  console.log(`page ${slug}`);
}

const site = parse(await readFile(join(ROOT, 'src/content/settings/site.yml'), 'utf8'));
await api('PATCH', '/items/shop_info', {
  name: site.name,
  description: site.description,
  address_line1: site.address_line1,
  address_line2: site.address_line2,
  phone: site.phone,
  email: site.email,
  hours: site.hours,
  review_url: site.review_url,
  map_query: site.map_query,
  map_location: site.map_location ?? null,
  instagram: site.instagram ?? null,
  facebook: site.facebook ?? null,
  tiktok: site.tiktok ?? null,
  accounts_note: site.accounts_note ?? null,
  credit: site.credit ?? null,
});
console.log('shop info imported');

// ---------- the website's read-only login ----------
const websiteToken = randomBytes(24).toString('hex');
await api('POST', '/users', {
  email: 'website@example.com',
  first_name: 'Website',
  last_name: '(read only)',
  role: website.role,
  token: websiteToken,
});
// Save the key where the site's .env can find it
const envText = await readFile(envFile, 'utf8');
await writeFile(envFile, envText.replace(/\nWEBSITE_TOKEN=.*$/m, '').trimEnd() + `\nWEBSITE_TOKEN=${websiteToken}\n`);
console.log('website login created (key saved as WEBSITE_TOKEN in directus/.env)');
// And in the site's own .env, if it reads from Directus (see .env.example)
const siteEnvFile = join(ROOT, '.env');
if (isMain) try {
  const siteEnv = await readFile(siteEnvFile, 'utf8');
  if (/^DIRECTUS_TOKEN=/m.test(siteEnv)) {
    await writeFile(siteEnvFile, siteEnv.replace(/^DIRECTUS_TOKEN=.*$/m, `DIRECTUS_TOKEN=${websiteToken}`));
    console.log('updated DIRECTUS_TOKEN in the site\'s .env');
  }
} catch {
  // No site .env yet
}

// ---------- "Get sign-in link" button on logins ----------
await api('POST', '/fields/directus_users', {
  field: 'sign_in_link',
  type: 'alias',
  meta: meta({
    interface: 'signin-link',
    special: ['alias', 'no-data'],
    label: 'Sign-in link',
    note: 'Makes a link you can text to an artist so they can set their password. Works once, for 24 hours.',
  }),
});

// ---------- admin panel settings (checks, previews, list views, branding) ----------
// ---------- the shop page's second photo list, Shop life ----------
await import('./add-shop-life.mjs');

// ---------- the booking page's scam warning ----------
await import('./add-book-warning.mjs');

// ---------- the owners' "Website content" dashboard in Insights ----------
await import('./add-dashboard.mjs');

await import('./admin-settings.mjs');
