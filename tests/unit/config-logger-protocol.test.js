const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { resolvePaths, getDeviceId } = require('../../src/main/config');
const { createLogger } = require('../../src/main/logger');
const { resolveInRoots } = require('../../src/main/protocol');
const { isAllowedUrl } = require('../../src/main/window');

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'ha-'));

test('portable mode when marker file exists next to executable', () => {
  const exec = tmp();
  fs.writeFileSync(path.join(exec, 'portable.txt'), '');
  const p = resolvePaths({ isPackaged: true, execDir: exec, userDataDir: '/x', devRoot: '/y' });
  assert.ok(p.portable);
  assert.ok(p.dataDir.startsWith(exec));
  const q = resolvePaths({ isPackaged: true, execDir: tmp(), userDataDir: '/x', devRoot: '/y' });
  assert.strictEqual(q.dataDir, '/x');
});

test('device id is created once and stable', () => {
  const d = tmp();
  assert.strictEqual(getDeviceId(d), getDeviceId(d));
});

test('logger rotates by size and keeps at most N files', () => {
  const dir = tmp();
  const log = createLogger({ dir, maxBytes: 200, maxFiles: 3 });
  for (let i = 0; i < 50; i++) log.info('line ' + i);
  const files = fs.readdirSync(dir).filter((f) => f.startsWith('app'));
  assert.ok(files.length > 1 && files.length <= 3, files.join());
});

test('app-media resolver rejects traversal and accepts files inside root', () => {
  const root = tmp();
  fs.mkdirSync(path.join(root, 'class-4'));
  fs.writeFileSync(path.join(root, 'class-4', 'a.mp3'), 'x');
  fs.writeFileSync(path.join(path.dirname(root), 'secret.txt'), 's');
  assert.ok(resolveInRoots('/class-4/a.mp3', [root]));
  for (const bad of ['/../secret.txt', '/class-4/../../secret.txt', '/%2e%2e/secret.txt', '/class-4/%2e%2e%2f%2e%2e%2fsecret.txt', '/missing.mp3', '/class-4', '/a\0b']) {
    assert.strictEqual(resolveInRoots(bad, [root]), null, bad);
  }
});

test('navigation allow-list blocks external URLs', () => {
  assert.ok(isAllowedUrl('file:///app/index.html'));
  assert.ok(!isAllowedUrl('https://example.com'));
  assert.ok(!isAllowedUrl('http://localhost:3000'));
});
