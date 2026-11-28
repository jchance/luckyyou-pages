// Permission rules the Directus permission screens can't express.
//
// 1. Only owners and admins can comment. Directus lets every app user comment on anything
//    they can see, and that can't be switched off per role.
// 2. Artists can only add photos to their own gallery. The gallery is a separate table of
//    rows (artist + file), and Directus can't check the artist's owner when a row is created.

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
export default ({ filter }) => {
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

  filter('artists_files.items.create', async (payload, _meta, { accountability, database }) => {
    for (const row of Array.isArray(payload) ? payload : [payload]) await checkGalleryRow(row.artists_id, accountability, database);
    return payload;
  });
  filter('artists_files.items.update', async (payload, _meta, { accountability, database }) => {
    if (payload && 'artists_id' in payload) await checkGalleryRow(payload.artists_id, accountability, database);
    return payload;
  });
};
