import { h } from '../dom.js';
import { t } from '../i18n.js';
import { go } from '../router.js';

let shown = false; // splash appears once per launch

export function splash() {
  if (shown) { go('gateway'); return null; }
  shown = true;
  setTimeout(() => go('gateway'), 2500);
  return h('section', { class: 'splash' },
    h('div', {}, h('h1', {}, t('app.name')), h('p', { class: 'muted' }, t('splash.tagline'))));
}
