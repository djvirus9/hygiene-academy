'use strict';
const v = require('../../shared/validators');
const { AppError } = require('../../shared/result');

// Settings the renderer may change. Everything else is rejected.
const WRITABLE = {
  default_locale: v.oneOf(['hi', 'en']),
  narration_default: v.oneOf(['on', 'off']),
  text_size: v.oneOf(['normal', 'large', 'xlarge']),
  reduced_motion: v.oneOf(['on', 'off']),
  digits: v.oneOf(['latin', 'devanagari']),
};

const defs = {
  'app:getInfo': {
    validate: v.none(),
    run: (ctx) => ({ name: 'Hygiene Academy', version: ctx.appVersion, locale: 'hi' }),
  },
  'app:getSettings': {
    validate: v.none(),
    run: (ctx) => {
      const out = {};
      for (const r of ctx.db.prepare('SELECT key, value FROM settings').all()) {
        if (r.key in WRITABLE || ['school_name', 'allow_self_registration', 'inactivity_timeout_sec', 'low_resource', 'kiosk_mode'].includes(r.key)) out[r.key] = r.value;
      }
      return out;
    },
  },
  'app:setSetting': {
    validate: v.object({ key: v.str({ min: 1, max: 40 }), value: v.str({ max: 40 }) }),
    run: (ctx, { key, value }) => {
      const check = WRITABLE[key];
      if (!check) throw new AppError('FORBIDDEN', 'error.forbidden');
      if (!check(value).ok) throw new AppError('VALIDATION', 'error.validation');
      ctx.db.prepare(
        'INSERT INTO settings (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value=excluded.value, updated_at=excluded.updated_at'
      ).run(key, value, new Date().toISOString());
      return { key, value };
    },
  },
};

module.exports = { defs, WRITABLE };
