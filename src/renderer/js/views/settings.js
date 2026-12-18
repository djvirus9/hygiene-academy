import { h } from '../dom.js';
import { t } from '../i18n.js';
import { go } from '../router.js';
import { api } from '../api.js';
import * as state from '../state.js';
import { applyPrefs, renderTopbar } from '../ui.js';

export function settings() {
  const s = state.get().student;
  const prefs = { ...s.prefs };
  const msg = h('p', { class: 'muted', 'aria-live': 'polite' });
  const save = async (patch) => {
    Object.assign(prefs, patch);
    try {
      await api.students.updatePreferences(patch);
      state.set({ student: { ...s, prefs: { ...prefs } } });
      applyPrefs(prefs, state.get().settings);
      renderTopbar();
      msg.textContent = t('settings.saved');
      go('settings');
    } catch (e) { msg.textContent = t(e.messageKey || 'error.internal'); }
  };
  const select = (id, labelKey, key, values, current) => h('div', { class: 'field' },
    h('label', { for: id }, t(labelKey)),
    h('select', { id, onChange: (e) => save({ [key]: e.target.value }) },
      values.map(([val, lk]) => h('option', { value: val, selected: val === current }, t(lk)))));
  return h('section', { class: 'stack' },
    h('h1', {}, t('settings.title')),
    select('s-lang', 'settings.language', 'locale', [['hi', 'settings.lang.hi'], ['en', 'settings.lang.en']], prefs.locale || state.get().settings.default_locale || 'hi'),
    select('s-nar', 'settings.narration', 'narration', [['on', 'settings.on'], ['off', 'settings.off']], prefs.narration || state.get().settings.narration_default || 'on'),
    select('s-txt', 'settings.textSize', 'textSize', [['normal', 'settings.size.normal'], ['large', 'settings.size.large'], ['xlarge', 'settings.size.xlarge']], prefs.textSize || 'normal'),
    select('s-mot', 'settings.motion', 'motion', [['normal', 'settings.motion.normal'], ['reduced', 'settings.motion.reduced']], prefs.motion || 'normal'),
    s.hasPin !== undefined && !['A'].includes(s.band) && s.classLevelId !== 'class-3' ? h('div', { class: 'card' }, h('p', {}, t('settings.pinHelp')),
      h('button', { class: 'btn', type: 'button', onClick: () => go('setPin') }, t(s.hasPin ? 'settings.changePin' : 'settings.setPin'))) : null,
    msg,
    h('button', { class: 'btn', type: 'button', onClick: () => go('dashboard') }, '← ', t('common.back')));
}

export function setPin() {
  const SH = ['circle', 'square', 'triangle', 'star', 'heart', 'moon', 'sun', 'drop'];
  let picked = [];
  const dots = h('p', { class: 'center', 'aria-live': 'polite' });
  const msg = h('p', { 'aria-live': 'polite' });
  const draw = () => { dots.textContent = '● '.repeat(picked.length) + '○ '.repeat(4 - picked.length); };
  draw();
  return h('section', { class: 'stack center' }, h('h1', {}, t('settings.setPin')), dots, msg,
    h('div', { class: 'grid' }, SH.map((ic) => h('button', { class: 'card clickable tile', type: 'button', 'aria-label': t(`pin.icon.${ic}`), onClick: async () => {
      if (picked.length >= 4) return;
      picked.push(ic); draw();
      if (picked.length === 4) {
        try { await api.students.setPin({ pin: picked.join('-') }); state.set({ student: { ...state.get().student, hasPin: true } }); msg.textContent = t('settings.saved'); setTimeout(() => go('settings'), 800); }
        catch (e) { msg.textContent = t(e.messageKey || 'error.internal'); picked = []; draw(); }
      }
    } }, t(`pin.icon.${ic}`)))),
    h('button', { class: 'btn', type: 'button', onClick: () => go('settings') }, t('common.back')));
}
