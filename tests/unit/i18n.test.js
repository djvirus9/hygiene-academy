const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..', '..', 'src', 'renderer');
const hi = require(path.join(root, 'i18n', 'hi.json'));
const en = require(path.join(root, 'i18n', 'en.json'));

function walk(d, out = []) {
  for (const e of fs.readdirSync(d, { withFileTypes: true })) {
    const p = path.join(d, e.name);
    if (e.isDirectory()) walk(p, out); else if (p.endsWith('.js')) out.push(p);
  }
  return out;
}

test('every static t(key) used in the renderer exists in hi.json', () => {
  const missing = [];
  for (const f of walk(path.join(root, 'js'))) {
    const src = fs.readFileSync(f, 'utf8');
    for (const m of src.matchAll(/\bt\(\s*['"]([\w.-]+)['"]/g)) if (!(m[1] in hi)) missing.push(`${path.basename(f)}: ${m[1]}`);
    for (const m of src.matchAll(/\bt\(\s*`([\w.-]+)\$\{/g)) { // dynamic prefixes must have at least one key
      assert.ok(Object.keys(hi).some((k) => k.startsWith(m[1])), `no keys for prefix ${m[1]}`);
    }
  }
  assert.deepStrictEqual(missing, []);
});

test('hi and en have identical key sets and no empty values', () => {
  assert.deepStrictEqual(Object.keys(hi).sort(), Object.keys(en).sort());
  for (const [k, v] of Object.entries({ ...hi })) assert.ok(v.trim(), k);
});

test('every messageKey thrown by main services exists in hi.json', () => {
  const missing = new Set();
  const dir = path.join(__dirname, '..', '..', 'src', 'main');
  for (const f of walk(dir)) {
    for (const m of fs.readFileSync(f, 'utf8').matchAll(/AppError\('[A-Z_]+',\s*'([\w.]+)'/g)) if (!(m[1] in hi)) missing.add(m[1]);
  }
  assert.deepStrictEqual([...missing], []);
});
