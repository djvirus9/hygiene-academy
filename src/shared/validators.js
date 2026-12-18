'use strict';
// Tiny input validators shared by main and tests. Each returns { ok, value } or { ok:false, details }.

const fail = (details) => ({ ok: false, details });
const good = (value) => ({ ok: true, value });

const str = ({ min = 0, max = 500, pattern } = {}) => (v) => {
  if (typeof v !== 'string') return fail('expected string');
  if (v.length < min || v.length > max) return fail(`length must be ${min}..${max}`);
  if (pattern && !pattern.test(v)) return fail('bad format');
  return good(v);
};
const oneOf = (list) => (v) => (list.includes(v) ? good(v) : fail(`expected one of ${list.join(',')}`));
const int = ({ min = -Infinity, max = Infinity } = {}) => (v) =>
  Number.isInteger(v) && v >= min && v <= max ? good(v) : fail('expected integer in range');
const bool = () => (v) => (typeof v === 'boolean' ? good(v) : fail('expected boolean'));
const uuid = () => str({ min: 36, max: 36, pattern: /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i });
const slug = () => str({ min: 1, max: 80, pattern: /^[a-z0-9][a-z0-9-]*$/ });

/** object({ a: str(), b: optional(int()) }) rejects unknown keys. */
const optional = (check) => Object.assign((v) => (v === undefined ? good(undefined) : check(v)), { optional: true });
const object = (shape) => (v) => {
  if (v === null || typeof v !== 'object' || Array.isArray(v)) return fail('expected object');
  const out = {};
  for (const k of Object.keys(v)) if (!(k in shape)) return fail(`unknown field ${k}`);
  for (const [k, check] of Object.entries(shape)) {
    if (!(k in v) && check.optional) continue;
    const r = check(v[k]);
    if (!r.ok) return fail(`${k}: ${r.details}`);
    if (r.value !== undefined) out[k] = r.value;
  }
  return good(out);
};
const array = (check, { min = 0, max = 100 } = {}) => (v) => {
  if (!Array.isArray(v) || v.length < min || v.length > max) return fail('expected array');
  const out = [];
  for (const x of v) { const r = check(x); if (!r.ok) return fail(`item: ${r.details}`); out.push(r.value); }
  return good(out);
};
const none = () => (v) => (v === undefined || v === null ? good(undefined) : fail('no input expected'));

module.exports = { str, oneOf, int, bool, uuid, slug, object, optional, array, none };
