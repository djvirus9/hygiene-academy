import { t } from './i18n.js';

/**
 * Central narration service. One audio element, a queue, no overlap.
 * Missing or failing files never break a screen: they are skipped and logged to the console.
 */
let muted = false;
let queue = [];
let current = null;
let last = [];
const el = new Audio();
el.preload = 'auto';
const listeners = new Set();

function emit() { listeners.forEach((f) => f({ muted, playing: !!current })); }

function next() {
  current = queue.shift() || null;
  if (!current) { emit(); return; }
  el.src = current;
  el.play().catch(() => { console.warn('audio failed', current); next(); });
  emit();
}
el.addEventListener('ended', next);
el.addEventListener('error', () => { console.warn('audio missing', current); next(); });

export const audio = {
  setMuted(m) { muted = !!m; if (muted) this.stop(); emit(); },
  isMuted() { return muted; },
  /** Stop everything and drop the queue. Called on every navigation. */
  stop() { queue = []; current = null; el.pause(); el.removeAttribute('src'); emit(); },
  /** Replace current narration with these URLs, played in order. Ignored when muted unless force. */
  play(urls, { force = false } = {}) {
    const list = (Array.isArray(urls) ? urls : [urls]).filter(Boolean);
    last = list;
    if (!list.length || (muted && !force)) return;
    queue = list.slice();
    el.pause();
    next();
  },
  replay() { if (last.length) this.play(last, { force: true }); },
  hasLast() { return last.length > 0; },
  onChange(f) { listeners.add(f); return () => listeners.delete(f); },
  label() { return muted ? t('common.unmute') : t('common.mute'); },
};
