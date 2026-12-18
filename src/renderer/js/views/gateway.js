import { h } from '../dom.js';
import { t } from '../i18n.js';

export function gateway() {
  return h('section', { class: 'stack center' },
    h('h1', {}, t('gateway.title')),
    h('div', { class: 'grid' },
      h('button', { class: 'card clickable tile', type: 'button' }, t('gateway.newStudent')),
      h('button', { class: 'card clickable tile', type: 'button' }, t('gateway.existingStudent'))));
}
