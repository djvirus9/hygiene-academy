const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { check } = require('../../tools/arch-check/rules');

function project(files) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ha-arch-'));
  for (const [f, body] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(root, f)), { recursive: true });
    fs.writeFileSync(path.join(root, f), body);
  }
  return root;
}

test('require("fs") in the renderer fails the check', () => {
  const p = check(project({ 'src/renderer/js/x.js': "const fs = require('fs');\n" }));
  assert.ok(p.some((x) => x.rule === 'renderer-no-node'));
});
test('nodeIntegration:true fails', () => {
  assert.ok(check(project({ 'src/main/w.js': 'webPreferences: { nodeIntegration: true }' })).length);
});
test('machine path, Devanagari text, remote fetch, pixel layout all fail', () => {
  assert.ok(check(project({ 'src/main/a.js': "const p = '/Users/me/x';" })).some((x) => x.rule === 'no-machine-paths'));
  assert.ok(check(project({ 'src/renderer/js/a.js': "const s = 'नमस्ते';" })).some((x) => x.rule === 'no-text-in-js'));
  assert.ok(check(project({ 'src/renderer/js/a.js': "fetch('https://x.com/a')" })).some((x) => x.rule === 'no-network'));
  assert.ok(check(project({ 'src/renderer/js/a.js': "el.style.left = '10px';" })).some((x) => x.rule === 'no-pixel-layout-in-js'));
  assert.ok(check(project({ 'src/renderer/js/b.js': 'new Audio()' })).some((x) => x.rule === 'single-asset-loader'));
});
test('clean project passes', () => {
  assert.strictEqual(check(project({ 'src/renderer/js/ok.js': "import { h } from './dom.js';\n" })).length, 0);
});
