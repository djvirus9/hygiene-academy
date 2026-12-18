import { setLocale, applyStatic } from './i18n.js';
import { go, define } from './router.js';
import * as state from './state.js';
import { audio } from './audio.js';
import { splash } from './views/splash.js';
import { gateway } from './views/gateway.js';

async function boot() {
  let settings = {};
  if (window.api) {
    const r = await window.api.app.getSettings();
    if (r.ok) settings = r.data;
  }
  state.set({ settings });
  setLocale(settings.default_locale || 'hi');
  applyStatic();
  audio.setMuted(settings.narration_default === 'off');
  define('splash', splash);
  define('gateway', gateway);
  await go('splash');
}

boot();
