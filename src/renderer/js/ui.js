import { h, clear } from './dom.js';
import { t, getLocale, setLocale, num } from './i18n.js';
import { audio } from './audio.js';
import * as state from './state.js';
import { go } from './router.js';

/** A button that replays the current narration. Disabled when there is nothing to play. */
export function replayButton() {
  const b = h('button', { class: 'btn ghost', type: 'button', 'aria-label': t('common.replay'), onClick: () => audio.replay() }, '🔊 ', t('common.replay'));
  b.disabled = !audio.hasLast();
  return b;
}

export function narrate(urlMap) {
  const url = urlMap && (urlMap[getLocale()] || urlMap.hi);
  audio.play(url ? [url] : []);
}

export function errorCard(e, retry) {
  return h('div', { class: 'card', role: 'alert' },
    h('p', { class: 'error-text' }, t(e && e.messageKey ? e.messageKey : 'error.internal')),
    retry ? h('button', { class: 'btn', type: 'button', onClick: retry }, t('common.retry')) : null);
}

/** Wrap an async view: shows loading, then content or an error card. */
export function guarded(build) {
  const box = h('div', { 'aria-busy': 'true' }, h('p', { class: 'muted' }, t('common.loading')));
  const run = async () => {
    try { const n = await build(); clear(box); box.removeAttribute('aria-busy'); box.append(n); }
    catch (e) { console.error(e); clear(box); box.removeAttribute('aria-busy'); box.append(errorCard(e, run)); }
  };
  run();
  return box;
}

export function applyPrefs(prefs = {}, settings = {}) {
  const root = document.documentElement;
  const loc = prefs.locale || settings.default_locale || 'hi';
  setLocale(loc);
  root.dataset.text = prefs.textSize || settings.text_size || 'normal';
  root.dataset.motion = prefs.motion || (settings.reduced_motion === 'on' || settings.low_resource === 'on' ? 'reduced' : 'normal');
  audio.setMuted((prefs.narration || settings.narration_default || 'on') === 'off');
}

export function setBand(band) { document.documentElement.dataset.band = band || 'B'; }

export function renderTopbar() {
  const bar = document.getElementById('topbar');
  const s = state.get().student;
  clear(bar);
  if (!s) { bar.hidden = true; return; }
  bar.hidden = false;
  const mute = h('button', { class: 'btn ghost', type: 'button', 'aria-pressed': String(audio.isMuted()), onClick: () => {
    audio.setMuted(!audio.isMuted());
    mute.setAttribute('aria-pressed', String(audio.isMuted()));
    mute.textContent = (audio.isMuted() ? '🔇 ' : '🔊 ') + audio.label();
  } }, (audio.isMuted() ? '🔇 ' : '🔊 ') + audio.label());
  bar.append(
    h('button', { class: 'btn ghost', type: 'button', onClick: () => go('dashboard') }, '🏠 ', t('common.home')),
    h('span', { class: 'grow' }, s.displayName),
    h('span', { class: 'pill' }, `${num(s.totalPoints)} ${t('common.points')}`),
    mute,
    h('button', { class: 'btn ghost', type: 'button', onClick: () => go('settings') }, '⚙ ', t('settings.title')),
    h('button', { class: 'btn ghost', type: 'button', onClick: () => go('exit') }, t('common.exit')));
}

export function backButton(route, params) {
  return h('button', { class: 'btn', type: 'button', onClick: () => go(route, params) }, '← ', t('common.back'));
}

export const familyKey = (f) => `family.${f}`;

/** Chart.js is a local file, loaded on first use. */
export function loadChart() {
  if (window.Chart) return Promise.resolve(window.Chart);
  return new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = 'assets/vendor/chart.umd.js';
    s.onload = () => resolve(window.Chart);
    s.onerror = () => reject(new Error('chart.js missing'));
    document.head.append(s);
  });
}

/** Draw a chart into a canvas with an accessible label. Failure to load charts never breaks the page (tables stay). */
export async function drawChart(canvas, config) {
  try { const Chart = await loadChart(); Chart.defaults.animation = false; Chart.defaults.font.family = 'Noto Sans Devanagari, Noto Sans, sans-serif'; return new Chart(canvas, config); }
  catch (e) { console.warn('chart unavailable', e); canvas.hidden = true; return null; }
}
