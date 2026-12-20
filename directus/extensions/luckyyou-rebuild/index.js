// Rebuilds the website after content changes, so a save in Directus shows up on the site
// without anyone pushing a button.
//
// The site is static, built by Cloudflare Workers Builds. Calling its deploy hook
// (DEPLOY_HOOK_URL) starts a build, which takes a minute or two. The hook waits until
// nothing has changed for REBUILD_DELAY_SECONDS (120 by default), so an owner editing five
// things starts one build, not five. Edits to a draft artist or event don't change the site,
// so they don't start a build. Publishing, unpublishing and deleting do.
//
// Without DEPLOY_HOOK_URL (the local prototype) this does nothing.

const SITE_COLLECTIONS = new Set(['artists', 'artists_files', 'events', 'pages', 'pages_files', 'pages_life_files', 'shop_info']);
const WITH_DRAFTS = new Set(['artists', 'events']);

export default ({ action }, { env, database, logger }) => {
  const hook = env.DEPLOY_HOOK_URL ?? process.env.DEPLOY_HOOK_URL;
  if (!hook) return;
  const delay = Number(env.REBUILD_DELAY_SECONDS ?? process.env.REBUILD_DELAY_SECONDS ?? 120) * 1000;

  let timer;
  let reasons = new Set();

  async function rebuild() {
    const why = [...reasons].join(', ');
    reasons = new Set();
    try {
      const res = await fetch(hook, { method: 'POST' });
      if (!res.ok) throw new Error(`${res.status} ${await res.text()}`);
      logger.info(`Website rebuild started (${why})`);
    } catch (err) {
      logger.error(`Website rebuild failed to start (${why}): ${err.message}`);
    }
  }

  function schedule(collection) {
    reasons.add(collection);
    clearTimeout(timer);
    timer = setTimeout(rebuild, delay);
  }

  /** True when every item is (and stays) a draft, so the site doesn't change. */
  async function onlyDrafts(collection, keys) {
    if (!WITH_DRAFTS.has(collection)) return false;
    const rows = await database(collection).select('status').whereIn('id', keys);
    return rows.length > 0 && rows.every((r) => r.status !== 'published');
  }

  action('items.create', async ({ collection, payload }) => {
    if (!SITE_COLLECTIONS.has(collection)) return;
    if (WITH_DRAFTS.has(collection) && payload?.status !== 'published') return;
    schedule(collection);
  });

  action('items.update', async ({ collection, keys, payload }) => {
    if (!SITE_COLLECTIONS.has(collection)) return;
    // A status change in the payload always matters: publishing or taking an item down.
    if (payload && 'status' in payload) return schedule(collection);
    try {
      if (await onlyDrafts(collection, keys)) return;
    } catch (err) {
      logger.warn(`Couldn't check draft status, rebuilding anyway: ${err.message}`);
    }
    schedule(collection);
  });

  action('items.delete', async ({ collection }) => {
    if (SITE_COLLECTIONS.has(collection)) schedule(collection);
  });

  // A photo replaced in the file library keeps its id, so the site needs the new copy.
  action('files.update', async () => schedule('files'));
};
