// The "Get sign-in link" button on a login's page in the User Directory.
// Written as plain JavaScript with Vue render functions, so it needs no build step:
// Directus bundles it and supplies vue and @directus/extensions-sdk.
import { defineComponent, h, ref, onMounted, onUnmounted, resolveComponent } from 'vue';
import { useApi } from '@directus/extensions-sdk';

// Directus doesn't let you hide its built-in login fields, so this button also tidies the
// login page: when an owner (or admin) opens someone else's login, it hides the personal
// preference fields that only matter to that person, leaving name, email, password, status,
// role and this button. On your own login, everything shows as usual and this field hides.
const PERSONAL = [
  'avatar', 'location', 'title', 'description', 'tags', 'language', 'tfa_secret', 'appearance',
  'theme_light', 'theme_dark', 'theme_light_overrides', 'theme_dark_overrides', 'text_direction',
  'email_notifications', 'preferences_divider', 'theming_divider', 'last_page', 'auth_data',
];
// Admin-only settings: owners can't use them, admins still see them
const ADMIN_ONLY = ['token', 'policies', 'admin_divider', 'provider', 'external_identifier'];
const STYLE_ID = 'luckyyou-trim-login-page';

// Phones: Directus opens both side menus on a phone's first visit, covering the whole form
// until you tap outside twice. Start them closed instead. This runs when Directus loads its
// extensions, before the menus read these settings; after that, Directus remembers each
// person's choice as usual.
try {
  if (window.innerWidth < 960) {
    for (const key of ['nav-bar-collapsed', 'sidebar-collapsed']) {
      if (localStorage.getItem(key) === null) localStorage.setItem(key, 'true');
    }
  }
} catch {
  // Private browsing can block storage; nothing to do
}

// "Add to Home Screen": give the shortcut the site's app icon and the name "Lucky You"
// instead of a screenshot. admin-settings.mjs uploads the icon; files are public, so this
// works on the sign-in page too.
(async () => {
  try {
    const res = await fetch('/files?filter[title][_eq]=Lucky%20You%20app%20icon&fields=id&limit=1');
    const id = (await res.json()).data?.[0]?.id;
    if (!id) return;
    const add = (tag, attrs) => {
      const el = document.createElement(tag);
      Object.assign(el, attrs);
      document.head.appendChild(el);
    };
    add('link', { rel: 'apple-touch-icon', href: `/assets/${id}` });
    add('meta', { name: 'apple-mobile-web-app-title', content: 'Lucky You' });
    add('meta', { name: 'application-name', content: 'Lucky You' });
  } catch {
    // No icon; the browser uses its default
  }
})();
// Bigger photo previews in galleries (artist galleries, page photos, Shop life photos).
// Directus shows each photo as a 38px square from a 64px thumbnail, too small to tell photos
// apart. Show them at 160px, and ask Directus for its 300px thumbnail so they stay sharp.
{
  const style = document.createElement('style');
  style.id = 'luckyyou-gallery-thumbs';
  style.textContent = `
.many-to-many .v-list-item .render-template img {
  width: 160px !important; height: 160px !important; max-height: none !important;
  object-fit: cover; border-radius: 6px;
}
.many-to-many .v-list-item.block { height: auto !important; min-height: 0 !important; padding-block: 8px !important; }
.many-to-many .v-list-item .render-template { height: auto !important; max-height: none !important; align-items: center; gap: 12px; }
@media (max-width: 600px) {
  .many-to-many .v-list-item .render-template img { width: 96px !important; height: 96px !important; }
}
/* The "Recent edits" dashboard panel: Directus shows the collection name as a block, which
   wraps it onto a hidden second line. Keep it on the same line as the rest. */
.render-template > div[field="collection"] { display: inline-block; }`;
  document.head.appendChild(style);

  const SMALL = 'key=system-small-cover';
  const sharpen = (img) => {
    if (img.src.includes(SMALL) && img.closest('.many-to-many .render-template')) {
      img.src = img.src.replace(SMALL, 'key=system-medium-cover');
    }
  };
  new MutationObserver((changes) => {
    for (const c of changes) {
      if (c.type === 'attributes') sharpen(c.target);
      else for (const n of c.addedNodes) if (n.nodeType === 1) (n.tagName === 'IMG' ? [n] : n.querySelectorAll('img')).forEach(sharpen);
    }
  }).observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['src'] });
}

const hideFields = (fields) =>
  fields.map((f) => `.v-form > .field[data-collection="directus_users"][data-field="${f}"]`).join(',\n') + ' { display: none !important; }';
function setStyle(css) {
  let el = document.getElementById(STYLE_ID);
  if (!css) return el?.remove();
  if (!el) {
    el = document.createElement('style');
    el.id = STYLE_ID;
    document.head.appendChild(el);
  }
  el.textContent = css;
}

const SignInLink = defineComponent({
  props: {
    primaryKey: { type: [String, Number], default: null },
  },
  setup(props) {
    const api = useApi();
    const allowed = ref(false);
    const loading = ref(false);
    const link = ref(null);
    const expires = ref(null);
    const problem = ref(null);
    const copied = ref(false);

    const ownLogin = ref(false);
    onMounted(async () => {
      try {
        const me = await api.get('/users/me', { params: { fields: ['id', 'role.name'] } });
        const name = me.data.data.role?.name;
        allowed.value = name === 'Owner' || name === 'Administrator';
        ownLogin.value = props.primaryKey === me.data.data.id;
        if (ownLogin.value) setStyle(hideFields(['sign_in_link']));
        else if (name === 'Owner') setStyle(hideFields([...PERSONAL, ...ADMIN_ONLY]));
        else if (name === 'Administrator') setStyle(hideFields(PERSONAL));
      } catch {
        allowed.value = false;
      }
    });
    onUnmounted(() => setStyle(null));

    async function make() {
      loading.value = true;
      problem.value = null;
      copied.value = false;
      try {
        const res = await api.post(`/signin-link/${props.primaryKey}`);
        link.value = res.data.data.url;
        expires.value = new Date(res.data.data.expires);
      } catch (err) {
        problem.value = err?.response?.data?.errors?.[0]?.message ?? 'Couldn\'t make a link. Try again.';
      } finally {
        loading.value = false;
      }
    }

    async function copy() {
      try {
        await navigator.clipboard.writeText(link.value);
        copied.value = true;
      } catch {
        problem.value = 'Couldn\'t copy. Select the link and copy it by hand.';
      }
    }

    return () => {
      if (ownLogin.value) return null;
      if (!allowed.value) return h('p', { class: 'type-note' }, 'Ask an owner if you need a new sign-in link.');
      if (!props.primaryKey || props.primaryKey === '+') {
        return h('p', { class: 'type-note' }, 'Save this login first, then come back here to get a sign-in link.');
      }
      const VButton = resolveComponent('v-button');
      const VInput = resolveComponent('v-input');
      const VNotice = resolveComponent('v-notice');
      const children = [];
      if (link.value) {
        children.push(
          h(VInput, { modelValue: link.value, readonly: true, onFocus: (e) => e.target?.select?.() }),
          h('div', { style: 'display:flex;gap:8px;align-items:center;margin-top:8px;flex-wrap:wrap' }, [
            h(VButton, { onClick: copy }, () => (copied.value ? 'Copied' : 'Copy link')),
            h(VButton, { secondary: true, loading: loading.value, onClick: make }, () => 'Make a new link'),
          ]),
          h(
            'p',
            { class: 'type-note', style: 'margin-top:8px' },
            `Text this link to them. It works once, until ${expires.value.toLocaleString([], { weekday: 'short', hour: 'numeric', minute: '2-digit' })}. They'll pick a password, then sign in with their email and that password.`,
          ),
        );
      } else {
        children.push(h(VButton, { loading: loading.value, onClick: make }, () => 'Get sign-in link'));
      }
      if (problem.value) children.push(h(VNotice, { type: 'danger', style: 'margin-top:8px' }, () => problem.value));
      return h('div', children);
    };
  },
});

export default {
  id: 'signin-link',
  name: 'Sign-in link',
  icon: 'link',
  description: 'A button that makes a set-password link to text to an artist.',
  component: SignInLink,
  types: ['alias'],
  localTypes: ['presentation'],
  group: 'presentation',
  options: null,
};
