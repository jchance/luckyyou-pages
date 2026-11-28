// Checks the roles, permissions and extensions against the local Directus.
// It makes small changes (and undoes them), so run it on the prototype, not a real site.
// Run from the repo root: node directus/verify.mjs
import { readFile } from 'node:fs/promises';

// DIRECTUS_API and DIRECTUS_ENV_FILE point this at a throwaway copy for testing
const API = process.env.DIRECTUS_API ?? 'http://localhost:8055';
const env = Object.fromEntries(
  (await readFile(process.env.DIRECTUS_ENV_FILE ?? new URL('.env', import.meta.url), 'utf8'))
    .split('\n')
    .filter((l) => /^[A-Z_]+=/.test(l))
    .map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1)]),
);

function client(token) {
  return async (method, path, body) => {
    const res = await fetch(API + path, {
      method,
      headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), 'Content-Type': 'application/json' },
      body: body && JSON.stringify(body),
    });
    const text = await res.text();
    let json = null;
    try {
      json = text ? JSON.parse(text) : null;
    } catch {}
    return { status: res.status, data: json?.data ?? null, errors: json?.errors };
  };
}
async function signIn(email, password) {
  const r = await client()('POST', '/auth/login', { email, password });
  return r.data?.access_token ?? null;
}
const as = async (who) => client(await signIn(env[`${who}_EMAIL`], env[`${who}_PASSWORD`]));

let failed = 0;
function check(label, ok, detail = '') {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${!ok && detail ? `  (${detail})` : ''}`);
  if (!ok) failed++;
}
const denied = (r) => r.status === 403 || r.status === 400;

const admin = await as('ADMIN');
const kyleigh = await as('KYLEIGH');
const sam = await as('SAM');
const all = (await kyleigh('GET', '/items/artists?fields=id,slug,short_name,status,owner,gallery.id,gallery.directus_files_id&limit=-1')).data;
const bySlug = Object.fromEntries(all.map((a) => [a.slug, a]));
const k = bySlug.kyleigh;
const s = bySlug.sam;
const users = (await admin('GET', '/users?fields=id,email,role.name&limit=-1')).data;
const userId = (email) => users.find((u) => u.email === email)?.id;
const roles = (await admin('GET', '/roles?fields=id,name')).data;
const roleId = (name) => roles.find((r) => r.name === name)?.id;

console.log('\nArtist profiles');
check('Kyleigh can see every artist', all.length === 5);
let r = await kyleigh('PATCH', `/items/artists/${k.id}`, { short_name: 'Ky' });
check('Kyleigh can edit her own profile', r.status === 200 && r.data?.short_name === 'Ky');
await kyleigh('PATCH', `/items/artists/${k.id}`, { short_name: k.short_name });
r = await kyleigh('PATCH', `/items/artists/${k.id}`, { status: 'draft' });
check('Kyleigh can unpublish and publish her own profile', r.status === 200 && (await kyleigh('PATCH', `/items/artists/${k.id}`, { status: 'published' })).status === 200);
r = await kyleigh('PATCH', `/items/artists/${s.id}`, { short_name: 'Hacked' });
check(`Kyleigh can't edit Sam's profile`, r.status === 403, r.status);
r = await kyleigh('PATCH', `/items/artists/${k.id}`, { owner: s.owner });
check(`Kyleigh can't hand her profile to another login`, r.status === 403, r.status);
r = await kyleigh('PATCH', `/items/artists/${k.id}`, { slug: 'kyleigh-2' });
check(`Kyleigh can't change her page address`, r.status === 403, r.status);
r = await kyleigh('POST', '/items/artists', { name: 'Fake Artist' });
check(`Kyleigh can't create a new artist`, r.status === 403, r.status);
r = await kyleigh('DELETE', `/items/artists/${k.id}`);
check(`Kyleigh can't delete her profile`, r.status === 403, r.status);
r = await sam('PATCH', `/items/artists/${k.id}`, { short_name: 'Ky' });
check(`Sam (owner) can edit Kyleigh's profile`, r.status === 200);
await sam('PATCH', `/items/artists/${k.id}`, { short_name: k.short_name });

console.log('\nGalleries');
const samPhoto = s.gallery[0].directus_files_id;
r = await kyleigh('DELETE', `/items/artists_files/${s.gallery[0].id}`);
check(`Kyleigh can't remove a photo from Sam's gallery`, r.status === 403, r.status);
r = await kyleigh('POST', '/items/artists_files', { artists_id: s.id, directus_files_id: samPhoto });
check(`Kyleigh can't add a photo to Sam's gallery`, denied(r), r.status);
r = await kyleigh('PATCH', `/items/artists_files/${k.gallery[0].id}`, { artists_id: s.id });
check(`Kyleigh can't move her photo into Sam's gallery`, denied(r), r.status);
r = await kyleigh('PATCH', `/items/artists/${k.id}`, { gallery: { create: [{ directus_files_id: samPhoto }], update: [], delete: [] } });
check('Kyleigh can add a photo to her own gallery', r.status === 200, r.status);
const added = (await kyleigh('GET', `/items/artists_files?filter[artists_id][_eq]=${k.id}&filter[directus_files_id][_eq]=${samPhoto}&fields=id`)).data ?? [];
for (const row of added) await kyleigh('DELETE', `/items/artists_files/${row.id}`);

console.log('\nPages, events and shop info');
r = await sam('PATCH', '/items/pages/home', { award: 'Test award' });
check('Sam can edit a page', r.status === 200);
const home = (await admin('GET', '/items/pages/home')).data;
await admin('PATCH', '/items/pages/home', { award: home.award === 'Test award' ? (await readHomeAward()) : home.award });
r = await kyleigh('PATCH', '/items/pages/home', { award: 'Nope' });
check(`Kyleigh can't edit pages`, r.status === 403, r.status);
r = await kyleigh('PATCH', '/items/shop_info', { phone: '555' });
check(`Kyleigh can't edit shop info`, r.status === 403, r.status);
r = await sam('PATCH', '/items/shop_info', { phone: (await sam('GET', '/items/shop_info')).data.phone });
check('Sam can edit shop info', r.status === 200);
r = await kyleigh('POST', '/items/events', { title: 'Nope', slug: 'nope', start: '2027-01-01T12:00:00' });
check(`Kyleigh can't create events`, r.status === 403, r.status);
r = await sam('POST', '/items/events', { title: 'Verify test', slug: 'verify-test', start: '2027-01-01T12:00:00' });
check('Sam can create events, as drafts by default', r.status === 200 && r.data?.status === 'draft', r.status);
if (r.data) await sam('DELETE', `/items/events/${r.data.id}`);

console.log('\nFiles');
r = await sam('GET', '/folders');
check('Sam can open the file library (folders)', r.status === 200, r.status);
r = await kyleigh('GET', '/folders');
check('Kyleigh can open the file library (folders)', r.status === 200, r.status);

console.log('\nLogins');
r = await sam('GET', '/users?fields=first_name,role.name&limit=-1');
check('Sam can see each login\'s role', r.data?.some((u) => u.role?.name === 'Artist'));
r = await sam('POST', '/users', { first_name: 'Owner', last_name: 'Attempt', email: 'owner-attempt@example.com', role: roleId('Owner') });
check(`Sam can't create an Owner login`, denied(r), r.status);
if (r.data) await admin('DELETE', `/users/${r.data.id}`);
r = await sam('POST', '/users', { first_name: 'Test', last_name: 'Artist', email: 'test-artist@example.com', role: roleId('Artist') });
check('Sam can create an Artist login', r.status === 200, r.status);
const tempId = r.data?.id;
r = await sam('PATCH', `/users/${userId(env.ELLIE_EMAIL)}`, { first_name: 'Hacked' });
check(`Sam can't edit Ellie's login`, r.status === 403, r.status);
r = await sam('PATCH', `/users/${userId(env.ADMIN_EMAIL)}`, { status: 'suspended' });
check(`Sam can't suspend the admin login`, r.status === 403, r.status);
r = await sam('PATCH', `/users/${tempId}`, { role: roleId('Owner') });
check(`Sam can't promote an artist to Owner`, r.status === 403, r.status);
r = await sam('PATCH', `/users/${tempId}`, { status: 'suspended' });
check('Sam can suspend an artist login', r.status === 200 && r.data?.status === 'suspended', r.status);
r = await sam('PATCH', `/users/${tempId}`, { status: 'active' });
check('Sam can turn an artist login back on', r.status === 200, r.status);
r = await sam('DELETE', `/users/${tempId}`);
check(`Sam can't delete logins (suspend instead)`, r.status === 403, r.status);

console.log('\nSign-in links');
r = await sam('POST', `/signin-link/${userId(env.ELLIE_EMAIL)}`);
check(`Sam can't make a sign-in link for Ellie (an owner)`, r.status === 403, r.status);
r = await kyleigh('POST', `/signin-link/${tempId}`);
check(`Kyleigh can't make sign-in links`, r.status === 403, r.status);
r = await sam('POST', `/signin-link/${tempId}`);
check('Sam can make a sign-in link for an artist', r.status === 200 && r.data?.url?.startsWith(`${API}/admin/reset-password?token=`), r.status);
const linkToken = r.data ? new URL(r.data.url).searchParams.get('token') : null;
const newPassword = `Test-${Math.random().toString(36).slice(2)}`;
r = await client()('POST', '/auth/password/reset', { token: linkToken, password: newPassword });
check('The link lets the artist set a password', r.status === 204 || r.status === 200, `${r.status} ${JSON.stringify(r.errors)}`);
check('The artist can sign in with that password', Boolean(await signIn('test-artist@example.com', newPassword)));
r = await client()('POST', '/auth/password/reset', { token: linkToken, password: `${newPassword}-again` });
check('A used link stops working', r.status === 403 || r.status === 401, r.status);
if (tempId) await admin('DELETE', `/users/${tempId}`);

console.log('\nComments and shares');
r = await kyleigh('POST', '/comments', { collection: 'artists', item: String(k.id), comment: 'verify test' });
check(`Kyleigh can't comment`, r.status === 403, r.status);
if (r.data) await admin('DELETE', `/comments/${r.data.id}`);
r = await sam('POST', '/comments', { collection: 'artists', item: String(k.id), comment: 'verify test' });
check('Sam can comment', r.status === 200, r.status);
if (r.data) await admin('DELETE', `/comments/${r.data.id}`);
r = await kyleigh('POST', '/shares', { collection: 'events', item: '1', name: 'verify test' });
check(`Kyleigh can't create share links`, r.status === 403, r.status);
r = await sam('POST', '/shares', { collection: 'events', item: '1', name: 'verify test', role: roleId('Artist') });
check('Sam can create share links', r.status === 200, r.status);
if (r.data) await sam('DELETE', `/shares/${r.data.id}`);
r = await sam('POST', '/shares', { collection: 'events', item: '1', name: 'verify test', role: roleId('Administrator') });
check(`Sam can't make an admin-level share link`, denied(r), r.status);
if (r.data) await admin('DELETE', `/shares/${r.data.id}`);

console.log('\nSave-time checks');
r = await kyleigh('PATCH', `/items/artists/${k.id}`, { booking_url: 'venue.ink/@nope' });
check(`A booking link without https:// is refused`, r.status === 400, r.status);
r = await kyleigh('PATCH', `/items/artists/${k.id}`, { links: ['instagram.com/nope'] });
check(`A social account link without https:// is refused`, r.status === 400, r.status);
r = await kyleigh('PATCH', `/items/artists/${k.id}`, { booking_url: null });
const kyleighBooking = (await admin('GET', `/items/artists/${k.id}?fields=booking_url`)).data?.booking_url;
check('An empty booking link is fine', r.status === 200, r.status);
await admin('PATCH', `/items/artists/${k.id}`, { booking_url: kyleighBooking ?? null });
r = await sam('POST', '/items/events', { title: 'Bad slug', slug: 'Bad Slug!', start: '2027-01-01T12:00:00' });
check(`A page address with spaces or capitals is refused`, r.status === 400, r.status);
if (r.data) await admin('DELETE', `/items/events/${r.data.id}`);

console.log('\nPhotos and landing');
{
  // A 3,600 x 2,400 test image, uploaded the way an artist would
  const { default: sharpLib } = await import('sharp').catch(() => ({ default: null }));
  if (sharpLib) {
    const big = await sharpLib({ create: { width: 3600, height: 2400, channels: 3, background: '#c9a44c' } }).jpeg().toBuffer();
    const form = new FormData();
    form.append('file', new Blob([big], { type: 'image/jpeg' }), 'verify-big-photo.jpg');
    const kyleighToken = await signIn(env.KYLEIGH_EMAIL, env.KYLEIGH_PASSWORD);
    const up = await fetch(`${API}/files`, { method: 'POST', headers: { Authorization: `Bearer ${kyleighToken}` }, body: form }).then((x) => x.json());
    let size = null;
    for (let i = 0; i < 20 && up.data; i++) {
      await new Promise((ok) => setTimeout(ok, 500));
      size = (await admin('GET', `/files/${up.data.id}?fields=width,height`)).data;
      if (size?.width && size.width <= 2400) break;
    }
    check('Big uploaded photos are shrunk to 2,400px', size?.width === 2400 && size?.height === 1600, JSON.stringify(size));
    if (up.data) await admin('DELETE', `/files/${up.data.id}`);
  } else {
    check('Big uploaded photos are shrunk (needs sharp from the site\'s node_modules)', false);
  }
}
const kyleighUser = (await admin('GET', `/users/${userId(env.KYLEIGH_EMAIL)}?fields=last_page`)).data;
check('Artists open on their own profile until they go elsewhere', typeof kyleighUser?.last_page === 'string' && kyleighUser.last_page.startsWith('/content/artists/'), kyleighUser?.last_page);

console.log('\nWebsite key');
const site = client(env.WEBSITE_TOKEN);
r = await site('GET', '/items/artists?fields=slug&filter[status][_eq]=published');
check('The website key can read published artists', r.status === 200 && r.data?.length > 0, r.status);
r = await site('PATCH', `/items/artists/${k.id}`, { short_name: 'Nope' });
check(`The website key can't change anything`, r.status === 403, r.status);
r = await client()('GET', '/items/artists');
check(`Anonymous visitors can't read content through the API`, r.status === 403, r.status);
const photo = await fetch(`${API}/assets/${samPhoto}?width=400&format=webp`);
check('Anyone can load images (for the website)', photo.ok && photo.headers.get('content-type') === 'image/webp', photo.status);

async function readHomeAward() {
  const src = await readFile(new URL('../src/content/pages/home.md', import.meta.url), 'utf8');
  return src.match(/^award: (.*)$/m)?.[1] ?? null;
}

console.log(failed ? `\n${failed} check(s) failed` : '\nAll checks passed');
process.exit(failed ? 1 : 0);
