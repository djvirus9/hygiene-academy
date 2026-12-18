const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { openDatabase } = require('../../src/main/db/database');
const { registerIpc } = require('../../src/main/ipc');
const { indexContent } = require('../../src/main/services/content');

const CONTENT = path.join(__dirname, '..', '..', 'content');
const KEYS = ['id', 'sectionId', 'moduleId', 'classLevelId', 'studentId', 'attemptId', 'questionId', 'rollNumber', 'displayName', 'name', 'username', 'password', 'pin', 'key', 'value',
  'response', 'optionIds', 'order', 'timeMs', 'habitId', 'done', 'date', 'kind', 'csvText', 'dryRun', 'type', 'textHi', 'options', 'ids', 'moduleIds', 'label', 'status', 'on', 'seconds', 'itemType', 'gameId', 'imageRef', 'recoveryKey', 'newPassword', 'oldPassword', 'search', 'includeArchived'];

// Deterministic PRNG so failures are reproducible.
let seed = 1234567;
const rnd = () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; };
const pick = (a) => a[Math.floor(rnd() * a.length)];
const junk = () => pick([undefined, null, 0, -1, 1.5, NaN, 2 ** 53, true, false, '', 'x', 'a'.repeat(5000), '../../etc/passwd', "' OR 1=1 --", '<script>alert(1)</script>', '\0', '__proto__', [], [1, 2], ['a'], {}, { a: 1 },
  { __proto__: { polluted: true } }, JSON.parse('{"__proto__":{"polluted":true}}'), 'class-4', 'class-4-safe-water-01', 'handwash-before-eating', 'on', 'hi', 'single']);
const randomObject = () => { const o = {}; for (let i = 0; i < 1 + Math.floor(rnd() * 5); i++) o[pick(KEYS)] = junk(); return o; };

test('fuzz: no handler throws, leaks internals, or corrupts the database, for any session level', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ha-fz-'));
  const user = path.join(dir, 'content'); fs.mkdirSync(user);
  const db = openDatabase(path.join(dir, 't.db'));
  indexContent(db, [CONTENT, user], null);
  db.prepare("INSERT INTO sections (id, class_level_id, academic_year_id, name) VALUES ('sec','class-4','ay-default','A')").run();
  db.prepare("INSERT INTO students (id, display_name, roll_number, section_id, device_id, created_at, updated_at) VALUES ('st','A','1','sec','d','x','x')").run();
  const handlers = new Map();
  const cancel = async () => ({ canceled: true, filePaths: [] });
  const ctx = { db, deviceId: 'd', appVersion: '1.0.0', contentRoots: [CONTENT, user], showDrafts: true, checkSender: () => true, session: { studentId: null, teacher: null },
    paths: { dataDir: dir, userContentDir: user, backupDir: path.join(dir, 'b') }, dialog: { showSaveDialog: cancel, showOpenDialog: cancel }, printToPdf: async () => Buffer.alloc(1) };
  registerIpc({ handle: (c, f) => handlers.set(c, f) }, ctx, null);
  const SKIP = new Set(['teacher:quitApp', 'auth:logout', 'students:leave']);
  const ALLOWED = new Set(['VALIDATION', 'NOT_FOUND', 'CONFLICT', 'UNAUTHORIZED', 'FORBIDDEN', 'CONTENT_INVALID']);
  const bad = [];
  const levels = [
    () => { ctx.session.studentId = null; ctx.session.teacher = null; },
    () => { ctx.session.studentId = 'st'; ctx.session.teacher = null; },
    () => { ctx.session.studentId = null; ctx.session.teacher = { id: 'x', role: 'admin', name: 'T', lastActive: Date.now() }; },
  ];
  let calls = 0;
  for (const level of levels) {
    for (const [channel, fn] of handlers) {
      if (SKIP.has(channel)) continue;
      for (let i = 0; i < 40; i++) {
        level();
        const input = i < 8 ? junk() : randomObject();
        let r;
        try { r = await fn({}, input); } catch (e) { bad.push(`${channel} threw ${e.message}`); continue; }
        calls++;
        if (!r || typeof r.ok !== 'boolean') { bad.push(`${channel} returned non-envelope`); continue; }
        if (!r.ok && !ALLOWED.has(r.error.code)) bad.push(`${channel} ${r.error.code} for ${JSON.stringify(input)?.slice(0, 120)}`);
        if (!r.ok && Object.keys(r.error).some((k) => !['code', 'messageKey', 'details'].includes(k))) bad.push(`${channel} leaks extra error fields`);
      }
    }
  }
  assert.deepStrictEqual(bad.slice(0, 10), []);
  assert.ok(calls > 3000);
  assert.strictEqual({}.polluted, undefined, 'prototype pollution');
  assert.strictEqual(db.pragma('integrity_check', { simple: true }), 'ok');
  assert.strictEqual(db.pragma('foreign_key_check').length, 0);
});
