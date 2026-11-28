// Rules the Directus settings screens can't express.
//
// 1. Only owners and admins can comment. Directus lets every app user comment on anything
//    they can see, and that can't be switched off per role.
// 2. Artists can only add photos to their own gallery. The gallery is a separate table of
//    rows (artist + file), and Directus can't check the artist's owner when a row is created.
// 3. Official social account links must be full links (checked on save).
// 4. When an owner links a new artist's login to a profile, that login opens on the profile
//    the first time the artist signs in.

function forbidden(message) {
  const err = new Error(message);
  err.name = 'DirectusError';
  err.status = 403;
  err.code = 'FORBIDDEN';
  err.extensions = {};
  return err;
}

// Queries use the request's own database handle (ctx.database): inside a save, that's the
// open transaction, and SQLite has a single connection, so a separate query would wait forever.
export default ({ filter, action }, { database: db }) => {
  const roleCache = new Map();
  async function roleName(roleId, db) {
    if (!roleId) return null;
    if (!roleCache.has(roleId)) {
      const row = await db('directus_roles').select('name').where({ id: roleId }).first();
      roleCache.set(roleId, row?.name ?? null);
    }
    return roleCache.get(roleId);
  }
  // Is this request from an Artist login (not an owner, admin, or the server itself)?
  async function isArtist(accountability, db) {
    if (!accountability?.user || accountability.admin) return false;
    return (await roleName(accountability.role, db)) === 'Artist';
  }

  filter('comments.create', async (payload, _meta, { accountability, database }) => {
    if (await isArtist(accountability, database)) throw forbidden('Only owners can leave comments.');
    return payload;
  });
  filter('comments.update', async (payload, _meta, { accountability, database }) => {
    if (await isArtist(accountability, database)) throw forbidden('Only owners can leave comments.');
    return payload;
  });

  async function checkGalleryRow(artistId, accountability, db) {
    if (artistId == null || !(await isArtist(accountability, db))) return;
    const artist = await db('artists').select('owner').where({ id: artistId }).first();
    if (!artist || artist.owner !== accountability.user) throw forbidden('You can only add photos to your own gallery.');
  }

  // 3. Social account links must be full links. Field validation can't check each item in a
  //    list, and the site can't use "instagram.com/name" without https://.
  function checkLinks(payload) {
    if (!payload || !Array.isArray(payload.links)) return;
    const bad = payload.links.filter((l) => !/^https?:\/\/[^\s/]+\.[^\s]+$/.test(String(l).trim()));
    if (bad.length) {
      const err = new Error(
        `Official social accounts need the full link, starting with https:// (like https://www.instagram.com/yourname). Fix: ${bad.join(', ')}`,
      );
      err.name = 'DirectusError';
      err.status = 400;
      err.code = 'INVALID_PAYLOAD';
      err.extensions = { reason: err.message };
      throw err;
    }
  }
  filter('artists.items.create', async (payload) => {
    checkLinks(payload);
    return payload;
  });
  filter('artists.items.update', async (payload) => {
    checkLinks(payload);
    return payload;
  });

  filter('artists_files.items.create', async (payload, _meta, { accountability, database }) => {
    for (const row of Array.isArray(payload) ? payload : [payload]) await checkGalleryRow(row.artists_id, accountability, database);
    return payload;
  });
  filter('artists_files.items.update', async (payload, _meta, { accountability, database }) => {
    if (payload && 'artists_id' in payload) await checkGalleryRow(payload.artists_id, accountability, database);
    return payload;
  });

  // 4. Directus opens wherever a login last was; for a login that's never been used, that's
  //    nothing, so point it at the artist's profile.
  async function landOnProfile(artistId, ownerId) {
    if (!artistId || !ownerId) return;
    await db('directus_users').where({ id: ownerId }).whereNull('last_page').update({ last_page: `/content/artists/${artistId}` });
  }
  action('artists.items.create', async ({ key, payload }) => landOnProfile(key, payload?.owner));
  action('artists.items.update', async ({ keys, payload }) => {
    if (payload && payload.owner) for (const key of keys ?? []) await landOnProfile(key, payload.owner);
  });
};
