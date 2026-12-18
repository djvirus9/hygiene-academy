import { h } from '../dom.js';
import { t, pick } from '../i18n.js';
import { go } from '../router.js';
import { api } from '../api.js';
import * as state from '../state.js';
import { guarded, backButton, applyPrefs, setBand, narrate } from '../ui.js';
import { audio } from '../audio.js';

const PIN_ICONS = ['circle', 'square', 'triangle', 'star', 'heart', 'moon', 'sun', 'drop'];
const SHAPES = {
  circle: '<circle cx="12" cy="12" r="9"/>',
  square: '<rect x="4" y="4" width="16" height="16" rx="2"/>',
  triangle: '<path d="M12 3 22 21H2z"/>',
  star: '<path d="m12 2 3 7 7 .6-5.3 4.7 1.6 7.2L12 17.8 5.7 21.5l1.6-7.2L2 9.6 9 9z"/>',
  heart: '<path d="M12 21s-8-5.2-8-11a4.5 4.5 0 0 1 8-2.8A4.5 4.5 0 0 1 20 10c0 5.8-8 11-8 11z"/>',
  moon: '<path d="M20 14.5A8.5 8.5 0 1 1 9.5 4a7 7 0 0 0 10.5 10.5z"/>',
  sun: '<circle cx="12" cy="12" r="5"/><path d="M12 1v3M12 20v3M1 12h3M20 12h3M4 4l2 2M18 18l2 2M4 20l2-2M18 6l2-2" stroke="currentColor" stroke-width="2"/>',
  drop: '<path d="M12 2s7 7.5 7 12a7 7 0 0 1-14 0c0-4.5 7-12 7-12z"/>',
};

export function shapeIcon(name) {
  const span = document.createElement('span');
  const tpl = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  tpl.setAttribute('viewBox', '0 0 24 24'); tpl.setAttribute('width', '32'); tpl.setAttribute('height', '32');
  tpl.setAttribute('fill', 'currentColor'); tpl.setAttribute('aria-hidden', 'true');
  const doc = new DOMParser().parseFromString(`<svg xmlns="http://www.w3.org/2000/svg">${SHAPES[name]}</svg>`, 'image/svg+xml');
  for (const n of doc.documentElement.childNodes) tpl.append(document.importNode(n, true));
  span.append(tpl);
  return span;
}

export function gateway() {
  state.set({ student: null });
  setBand('B');
  applyPrefs({}, state.get().settings);
  document.getElementById('topbar').hidden = true;
  const reg = state.get().settings.allow_self_registration === 'on';
  return h('section', { class: 'stack center' },
    h('h1', {}, t('gateway.title')),
    h('div', { class: 'grid' },
      reg ? h('button', { class: 'card clickable tile', type: 'button', onClick: () => go('classPicker', { mode: 'new' }) }, t('gateway.newStudent')) : null,
      h('button', { class: 'card clickable tile', type: 'button', onClick: () => go('classPicker', { mode: 'existing' }) }, t('gateway.existingStudent'))),
    h('p', {}, h('button', { class: 'btn ghost', type: 'button', onClick: () => go('teacherEntry') }, t('gateway.teacher'))));
}

export function classPicker({ mode }) {
  return h('section', { class: 'stack' },
    h('h1', {}, t('entry.pickClass')),
    guarded(async () => {
      const classes = await api.students.listClasses();
      return h('div', { class: 'grid' }, classes.map((c) =>
        h('button', { class: 'card clickable tile', type: 'button', onClick: () => go('sectionPicker', { mode, classLevelId: c.id, band: c.band }) }, t(`class.${c.id}`))));
    }),
    backButton('gateway'));
}

export async function sectionPicker({ mode, classLevelId, band }) {
  const sections = await api.students.listSections({ classLevelId });
  if (sections.length === 1) { go(mode === 'new' ? 'newStudent' : 'rollPicker', { mode, classLevelId, band, sectionId: sections[0].id }); return null; }
  return h('section', { class: 'stack' },
    h('h1', {}, t('entry.pickSection')),
    sections.length ? h('div', { class: 'grid' }, sections.map((s) =>
      h('button', { class: 'card clickable tile', type: 'button', onClick: () => go(mode === 'new' ? 'newStudent' : 'rollPicker', { mode, classLevelId, band, sectionId: s.id }) }, s.name)))
      : h('div', { class: 'card' }, h('p', {}, t('entry.noSections'))),
    backButton('classPicker', { mode }));
}

export function rollPicker({ mode, classLevelId, band, sectionId }) {
  const msg = h('p', { class: 'error-text', role: 'alert' });
  return h('section', { class: 'stack' },
    h('h1', {}, t('entry.pickRoll')),
    msg,
    guarded(async () => {
      const list = await api.students.listRollNumbers({ sectionId });
      if (!list.length) return h('div', { class: 'card' }, h('p', {}, t('entry.noStudents')));
      return h('div', { class: 'grid' }, list.map((s) => h('button', { class: 'card clickable tile', type: 'button',
        onClick: async () => {
          try {
            const r = await api.students.enter({ sectionId, rollNumber: s.rollNumber });
            if (r.pinRequired) go('pinEntry', { studentId: s.id, name: s.displayName, back: { mode, classLevelId, band, sectionId } });
            else await startSession(r.profile);
          } catch (e) { msg.textContent = t(e.messageKey || 'error.internal'); }
        } }, h('span', {}, h('strong', {}, s.rollNumber), h('br'), h('span', { class: 'muted' }, s.displayName)))));
    }),
    backButton('sectionPicker', { mode, classLevelId, band }));
}

export function pinEntry({ studentId, name, back }) {
  let picked = [];
  const dots = h('p', { class: 'center', 'aria-live': 'polite' });
  const msg = h('p', { class: 'error-text', role: 'alert' });
  const draw = () => { dots.textContent = '● '.repeat(picked.length) + '○ '.repeat(4 - picked.length); };
  draw();
  const pad = h('div', { class: 'grid' }, PIN_ICONS.map((ic) => h('button', { class: 'card clickable tile', type: 'button', 'aria-label': t(`pin.icon.${ic}`),
    onClick: async () => {
      if (picked.length >= 4) return;
      picked.push(ic); draw();
      if (picked.length < 4) return;
      try {
        const r = await api.students.verifyPin({ studentId, pin: picked.join('-') });
        await startSession(r.profile);
      } catch (e) {
        picked = []; draw();
        msg.textContent = e.messageKey === 'pin.wrong' ? t('pin.wrong', { n: e.details.remaining }) : t(e.messageKey || 'error.internal');
        if (e.messageKey === 'pin.locked') pad.hidden = true;
      }
    } }, shapeIcon(ic))));
  return h('section', { class: 'stack center' },
    h('h1', {}, t('pin.title', { name })), dots, msg, pad, backButton('rollPicker', back));
}

export function newStudent({ classLevelId, sectionId, band }) {
  const input = h('input', { type: 'text', maxlength: '40', autocomplete: 'off', id: 'nm' });
  const msg = h('p', { class: 'error-text', role: 'alert' });
  return h('section', { class: 'stack' },
    h('h1', {}, t('entry.newTitle')),
    h('div', { class: 'field' }, h('label', { for: 'nm' }, t('entry.yourName')), input),
    msg,
    h('button', { class: 'btn primary', type: 'button', onClick: async () => {
      try { const r = await api.students.selfRegister({ sectionId, displayName: input.value }); await startSession(r.profile); }
      catch (e) { msg.textContent = t(e.messageKey || 'error.internal'); }
    } }, t('common.next')),
    backButton('sectionPicker', { mode: 'new', classLevelId, band }));
}

export async function startSession(profile) {
  state.set({ student: profile });
  setBand(profile.band);
  applyPrefs(profile.prefs, state.get().settings);
  await go('dashboard');
}

export async function exitSession() {
  await api.students.leave().catch(() => {});
  audio.stop();
  await go('gateway');
  return null;
}

export { narrate, pick };
