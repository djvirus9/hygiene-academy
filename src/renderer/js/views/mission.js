import { h } from '../dom.js';
import { t, pick, getLocale } from '../i18n.js';
import { go } from '../router.js';
import { api } from '../api.js';
import { guarded, narrate, replayButton, backButton, errorCard } from '../ui.js';
import { audio } from '../audio.js';
import * as state from '../state.js';

const ICON = { video: '▶', reading: '📖', quiz: '❓', game: '🎮', habit: '🌱', activity: '✋' };

function openItem(mod, index) {
  const it = mod.items[index];
  if (!it) { go('mission', { moduleId: mod.id }); return; }
  go(it.type === 'video' ? 'video' : it.type === 'reading' ? 'reading' : it.type === 'quiz' ? 'quiz' : it.type === 'game' ? 'game' : 'habit', { module: mod, index });
}
export function nextItem(mod, index) { openItem(mod, index + 1); }

export function mission({ moduleId }) {
  return h('section', { class: 'stack' }, guarded(async () => {
    const mod = await api.content.getModule({ id: moduleId });
    await api.learning.markItem({ moduleId, itemType: 'reading' }).catch(() => {});
    const as = await api.learning.assessmentStatus({ moduleId }).catch(() => ({ preAvailable: false }));
    return h('div', { class: 'stack' },
      as.preAvailable ? h('div', { class: 'card feedback retry' }, h('p', {}, t('assess.studentBanner')),
        h('button', { class: 'btn primary', type: 'button', onClick: () => go('quiz', { module: mod, index: mod.items.findIndex((i) => i.type === 'quiz'), kind: 'pre' }) }, t('assess.start'))) : null,
      h('h1', {}, pick(mod.title)), h('p', {}, pick(mod.description)),
      h('ol', { class: 'stack', style: { listStyle: 'none', padding: '0', margin: '0' } }, mod.items.map((it, i) =>
        h('li', {}, h('button', { class: 'card clickable', type: 'button', style: { width: '100%' }, onClick: () => openItem(mod, i) },
          h('span', { 'aria-hidden': 'true' }, ICON[it.type] || '•', ' '), h('strong', {}, t(`item.${it.type}`)),
          it.type === 'reading' ? h('span', { class: 'muted' }, ` — ${pick(it.text).slice(0, 40)}…`) : null)))),
      h('div', { class: 'row' }, h('button', { class: 'btn primary', type: 'button', onClick: () => openItem(mod, 0) }, t('mission.start')), backButton('dashboard')));
  }));
}

export function reading({ module: mod, index }) {
  const it = mod.items[index];
  narrate(it.audio);
  api.learning.markItem({ moduleId: mod.id, itemType: 'reading' }).catch(() => {});
  return h('section', { class: 'stack' },
    h('h1', {}, pick(mod.title)),
    h('div', { class: 'card' }, h('p', { style: { fontSize: 'var(--fs-h2)' } }, pick(it.text))),
    h('div', { class: 'row' }, replayButton(), h('button', { class: 'btn primary', type: 'button', onClick: () => nextItem(mod, index) }, t('common.next')), backButton('mission', { moduleId: mod.id })));
}

export function video({ module: mod, index }) {
  const it = mod.items[index];
  const loc = getLocale();
  let low = state.get().settings.low_resource === 'on' && !!it.lowUrl; // low-resource mode starts with the small video
  const v = h('video', { controls: true, preload: 'metadata', 'aria-label': pick(mod.title), style: { width: '100%', maxHeight: '60vh', background: '#000' } });
  const setSource = (keepTime) => {
    const at = keepTime ? v.currentTime : 0;
    v.src = (low && it.lowUrl) || it.url;
    if (at) v.addEventListener('loadedmetadata', () => { v.currentTime = at; }, { once: true });
  };
  for (const l of ['hi', 'en']) if (it.captions[l]) v.append(h('track', { kind: 'captions', srclang: l, label: t(`settings.lang.${l}`), src: it.captions[l], default: l === loc }));
  const msg = h('p', { class: 'error-text', role: 'alert' });
  v.addEventListener('error', () => { msg.textContent = t('video.missing'); });
  const save = () => { if (v.currentTime > 1 && !v.ended) api.learning.saveVideoPosition({ moduleId: mod.id, seconds: Math.floor(v.currentTime) }).catch(() => {}); };
  v.addEventListener('pause', save);
  v.addEventListener('ended', () => api.learning.saveVideoPosition({ moduleId: mod.id, seconds: 0 }).catch(() => {}));
  window.addEventListener('pagehide', save, { once: true });
  setSource(false);
  api.learning.getVideoPosition({ moduleId: mod.id }).then((r) => {
    if (r.seconds > 1) v.addEventListener('loadedmetadata', () => { v.currentTime = r.seconds; }, { once: true });
  }).catch(() => {});
  const lowBtn = it.lowUrl ? h('button', { class: 'btn', type: 'button', 'aria-pressed': String(low), onClick: () => {
    low = !low; lowBtn.setAttribute('aria-pressed', String(low)); setSource(true); v.play().catch(() => {});
  } }, t('video.lowQuality')) : null;
  return h('section', { class: 'stack' }, h('h1', {}, pick(mod.title)), v, msg,
    h('div', { class: 'row' }, lowBtn, h('button', { class: 'btn primary', type: 'button', onClick: () => { save(); nextItem(mod, index); } }, t('common.next')), backButton('mission', { moduleId: mod.id })));
}

export function habit({ module: mod, index }) {
  const it = mod.items[index];
  return h('section', { class: 'stack' }, h('h1', {}, t('habit.title')), guarded(async () => {
    const habits = await api.learning.listHabits();
    const hb = habits.find((x) => x.id === it.habitId);
    if (!hb) return errorCard({ messageKey: 'error.notFound' });
    const msg = h('p', { 'aria-live': 'polite' });
    narrate(null);
    return h('div', { class: 'stack' },
      h('div', { class: 'card' }, h('p', { class: 'muted' }, t('habit.prompt')), h('h2', {}, pick(hb.label))),
      msg,
      h('div', { class: 'row' },
        h('button', { class: 'btn primary', type: 'button', onClick: async (e) => {
          e.target.disabled = true;
          try { const r = await api.learning.logHabit({ habitId: hb.id, done: true }); msg.textContent = t(r.logged ? 'habit.thanks' : 'habit.already'); }
          catch (err) { msg.textContent = t(err.messageKey || 'error.internal'); e.target.disabled = false; }
        } }, t('habit.done')),
        h('button', { class: 'btn', type: 'button', onClick: () => nextItem(mod, index) }, t('common.next')),
        backButton('mission', { moduleId: mod.id })));
  }));
}
