// The "Get sign-in link" button on a login's page in the User Directory.
// Written as plain JavaScript with Vue render functions, so it needs no build step:
// Directus bundles it and supplies vue and @directus/extensions-sdk.
import { defineComponent, h, ref, onMounted, resolveComponent } from 'vue';
import { useApi } from '@directus/extensions-sdk';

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

    onMounted(async () => {
      try {
        const me = await api.get('/users/me', { params: { fields: ['role.name', 'role.id'] } });
        const name = me.data.data.role?.name;
        allowed.value = name === 'Owner' || name === 'Administrator';
      } catch {
        allowed.value = false;
      }
    });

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
