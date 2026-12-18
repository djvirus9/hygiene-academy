const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { openDatabase } = require('../../src/main/db/database');
const { registerIpc } = require('../../src/main/ipc');

function setup() {
  const db = openDatabase(path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'ha-ipc-')), 't.db'));
  const handlers = new Map();
  const ipcMain = { handle: (c, f) => handlers.set(c, f) };
  const channels = registerIpc(ipcMain, { db, appVersion: '0.0.1', checkSender: () => true }, null);
  const call = (c, input) => handlers.get(c)({}, input);
  return { db, handlers, channels, call };
}

test('getInfo returns envelope; extra input is a VALIDATION error', async () => {
  const { call } = setup();
  const r = await call('app:getInfo');
  assert.strictEqual(r.ok, true);
  assert.strictEqual(r.data.locale, 'hi');
  const bad = await call('app:getInfo', { x: 1 });
  assert.strictEqual(bad.error.code, 'VALIDATION');
});

test('setSetting validates key allow-list and value', async () => {
  const { call } = setup();
  assert.strictEqual((await call('app:setSetting', { key: 'device_id', value: 'x' })).error.code, 'FORBIDDEN');
  assert.strictEqual((await call('app:setSetting', { key: 'text_size', value: 'huge' })).error.code, 'VALIDATION');
  assert.strictEqual((await call('app:setSetting', 'nope')).error.code, 'VALIDATION');
  assert.strictEqual((await call('app:setSetting', { key: 'text_size', value: 'large' })).ok, true);
  assert.strictEqual((await call('app:getSettings')).data.text_size, 'large');
});

test('only declared channels are registered', () => {
  const { handlers, channels } = setup();
  assert.deepStrictEqual([...handlers.keys()].sort(), channels.sort());
});

test('untrusted sender is refused', async () => {
  const { db } = setup();
  const handlers = new Map();
  registerIpc({ handle: (c, f) => handlers.set(c, f) }, { db, appVersion: '1', checkSender: () => false }, null);
  assert.strictEqual((await handlers.get('app:getInfo')({})).error.code, 'FORBIDDEN');
});

test('internal errors do not leak raw messages', async () => {
  const { handlers } = setup();
  const r = await handlers.get('app:getSettings')({}, undefined); // fine
  assert.ok(r.ok);
  const { makeHandler } = require('../../src/main/ipc/register');
  const h = makeHandler({ validate: () => ({ ok: true }), run: () => { throw new Error('secret path /etc'); } }, {}, null);
  const e = await h({}, undefined);
  assert.deepStrictEqual(e, { ok: false, error: { code: 'INTERNAL', messageKey: 'error.internal' } });
});
