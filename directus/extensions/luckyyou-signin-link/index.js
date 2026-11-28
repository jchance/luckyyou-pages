// POST /signin-link/:userId -> { url, expires }
//
// Directus only emails password reset links. The artists don't use email, so this makes
// the same link Directus would email, for an owner to text instead. It opens Directus's own
// "set a new password" page.
//
// The link is built exactly like Directus's own (UsersService.requestPasswordReset in
// Directus 12.6): a JWT signed with SECRET, scope "password-reset", carrying a hash of the
// current password. So it expires after 24 hours and stops working once the password changes,
// which includes being used. Retest after Directus upgrades: verify.mjs checks it.
import { createHmac } from 'node:crypto';

const DAY = 24 * 60 * 60;

// Same as getSimpleHash in @directus/utils
function simpleHash(str) {
  let hash = 0;
  for (let i = 0; i < str.length; hash &= hash) hash = 31 * hash + str.charCodeAt(i++);
  return Math.abs(hash).toString(16);
}

const b64url = (input) => Buffer.from(input).toString('base64url');

function signJwt(payload, secret) {
  const head = b64url(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const body = b64url(JSON.stringify(payload));
  const sig = createHmac('sha256', secret).update(`${head}.${body}`).digest('base64url');
  return `${head}.${body}.${sig}`;
}

function error(res, status, message) {
  return res.status(status).json({ errors: [{ message, extensions: { code: status === 403 ? 'FORBIDDEN' : 'INVALID_PAYLOAD' } }] });
}

export default {
  id: 'signin-link',
  handler: (router, { env, database, logger }) => {
    router.post('/:userId', async (req, res) => {
      const acc = req.accountability;
      if (!acc?.user) return error(res, 403, 'Sign in first.');
      if (!env.SECRET) return error(res, 400, 'SECRET is not set on the server, so links would stop working on restart.');

      const roleName = async (roleId) => (roleId ? (await database('directus_roles').select('name').where({ id: roleId }).first())?.name : null);

      const isOwner = acc.admin || (await roleName(acc.role)) === 'Owner';
      if (!isOwner) return error(res, 403, 'Only owners can make sign-in links.');

      const user = await database('directus_users')
        .select('id', 'email', 'password', 'status', 'role', 'provider', 'first_name')
        .where({ id: req.params.userId })
        .first();
      if (!user) return error(res, 400, 'That login doesn\'t exist.');
      if (!acc.admin && (await roleName(user.role)) !== 'Artist') return error(res, 403, 'Owners can only make sign-in links for artist logins.');
      if (user.status !== 'active') return error(res, 400, `${user.first_name ?? 'This login'} is ${user.status}. Set the status to Active first.`);
      if (user.provider !== 'default') return error(res, 400, 'This login signs in another way, so it has no password to set.');
      if (!user.email) return error(res, 400, 'This login needs an email address first. Directus uses it as the sign-in name.');

      const now = Math.floor(Date.now() / 1000);
      const token = signJwt(
        { email: user.email, scope: 'password-reset', hash: simpleHash('' + user.password), iat: now, exp: now + DAY, iss: 'directus' },
        env.SECRET,
      );
      const url = new URL('admin/reset-password', String(env.PUBLIC_URL).replace(/\/?$/, '/'));
      url.searchParams.set('token', token);

      logger.info(`Sign-in link made for ${user.email} by ${acc.user}`);
      res.json({ data: { url: url.toString(), expires: new Date((now + DAY) * 1000).toISOString() } });
    });
  },
};
