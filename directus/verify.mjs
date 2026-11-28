// Checks the per-artist permissions against the local Directus.
// Run from the repo root: node directus/verify.mjs
import { readFile } from 'node:fs/promises';

const API = 'http://localhost:8055';
const env = Object.fromEntries(
  (await readFile(new URL('.env', import.meta.url), 'utf8'))
    .split('\n')
    .filter((l) => /^[A-Z_]+=/.test(l))
    .map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1)]),
);

async function as(who) {
  const r = await fetch(API + '/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: env[`${who}_EMAIL`], password: env[`${who}_PASSWORD`] }),
  }).then((r) => r.json());
  const token = r.data.access_token;
  return async (method, path, body) => {
    const res = await fetch(API + path, {
      method,
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: body && JSON.stringify(body),
    });
    const text = await res.text();
    return { status: res.status, data: text ? JSON.parse(text).data : null };
  };
}

let failed = 0;
function check(label, ok) {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}`);
  if (!ok) failed++;
}

const kyleigh = await as('KYLEIGH');
const sam = await as('SAM');
const all = (await kyleigh('GET', '/items/artists?fields=id,slug,short_name,owner,gallery.id&limit=-1')).data;
const bySlug = Object.fromEntries(all.map((a) => [a.slug, a]));
const k = bySlug.kyleigh;
const s = bySlug.sam;

check('Kyleigh can see every artist', all.length === 5);

let r = await kyleigh('PATCH', `/items/artists/${k.id}`, { short_name: 'Ky' });
check('Kyleigh can edit her own profile', r.status === 200 && r.data.short_name === 'Ky');
await kyleigh('PATCH', `/items/artists/${k.id}`, { short_name: k.short_name });

r = await kyleigh('PATCH', `/items/artists/${s.id}`, { short_name: 'Hacked' });
check(`Kyleigh can't edit Sam's profile (got ${r.status})`, r.status === 403);

r = await kyleigh('PATCH', `/items/artists/${k.id}`, { owner: s.owner });
check(`Kyleigh can't hand her profile to another login (got ${r.status})`, r.status === 403);

r = await kyleigh('DELETE', `/items/artists_files/${s.gallery[0].id}`);
check(`Kyleigh can't remove a photo from Sam's gallery (got ${r.status})`, r.status === 403);

r = await kyleigh('POST', '/items/artists', { name: 'Fake Artist' });
check(`Kyleigh can't create a new artist (got ${r.status})`, r.status === 403);

r = await kyleigh('DELETE', `/items/artists/${k.id}`);
check(`Kyleigh can't delete her profile (got ${r.status})`, r.status === 403);

r = await kyleigh('PATCH', '/items/shop_info', { phone: '555' });
check(`Kyleigh can't edit shop info (got ${r.status})`, r.status === 403);

r = await sam('PATCH', `/items/artists/${k.id}`, { short_name: 'Ky' });
check('Sam (owner) can edit Kyleigh\'s profile', r.status === 200);
await sam('PATCH', `/items/artists/${k.id}`, { short_name: k.short_name });

r = await sam('PATCH', '/items/shop_info', { phone: (await sam('GET', '/items/shop_info')).data.phone });
check('Sam (owner) can edit shop info', r.status === 200);

console.log(failed ? `\n${failed} check(s) failed` : '\nAll checks passed');
process.exit(failed ? 1 : 0);
