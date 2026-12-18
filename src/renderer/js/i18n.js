import hi from '../i18n/hi.json' with { type: 'json' };
import en from '../i18n/en.json' with { type: 'json' };

const dicts = { hi, en };
let locale = 'hi';
let digits = 'latin';

export function setLocale(l) {
  locale = dicts[l] ? l : 'hi';
  document.documentElement.lang = locale;
}
export function getLocale() { return locale; }
export function setDigits(d) { digits = d === 'devanagari' ? 'devanagari' : 'latin'; }

/** Lookup with fallback hi -> en -> raw key. */
export function t(key, params) {
  let s = dicts[locale][key] ?? dicts.hi[key] ?? dicts.en[key] ?? key;
  if (params) s = s.replace(/\{(\w+)\}/g, (_, k) => (k in params ? params[k] : `{${k}}`));
  return s;
}

/** Pick text from a { hi, en } map using the same fallback chain. */
export function pick(map) {
  if (!map) return '';
  return map[locale] ?? map.hi ?? map.en ?? '';
}

export function num(n) {
  return new Intl.NumberFormat(digits === 'devanagari' ? 'hi-IN-u-nu-deva' : 'en-IN').format(n);
}

export function applyStatic(root = document) {
  root.querySelectorAll('[data-i18n]').forEach((el) => { el.textContent = t(el.dataset.i18n); });
}

export const _dicts = dicts;
