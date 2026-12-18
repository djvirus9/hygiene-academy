const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const Database = require('better-sqlite3');
const { openDatabase } = require('../../src/main/db/database');
const { registerIpc } = require('../../src/main/ipc');
const { indexContent } = require('../../src/main/services/content');
const backup = require('../../src/main/services/backup');

const CONTENT = path.join(__dirname, '..', '..', 'content');
function setup(extra = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ha-t-'));
  const db = openDatabase(path.join(dir, 't.db'));
  indexContent(db, [CONTENT], null);
  const ctx = { db, dir, deviceId: 'd', appVersion: 't', contentRoots: [CONTENT], showDrafts: true, checkSender: () => true, session: { studentId: null, teacher: null }, paths: { dataDir: dir }, ...extra };
  const handlers = new Map();
  registerIpc({ handle: (c, f) => handlers.set(c, f) }, ctx, null);
  return { db, ctx, dir, call: (c, i) => handlers.get(c)({}, i) };
}
const setupTeacher = (t) => t.call('auth:setupFirstTeacher', { name: 'Sita', username: 'sita', password: 'secret1' });

test('every teacher/backup method needs login; student session is not enough', async () => {
  const t = setup();
  for (const c of ['teacher:listSections', 'teacher:sectionResults', 'teacher:reteach', 'backup:create', 'backup:restore', 'teacher:importCsv', 'teacher:resetPin']) {
    assert.strictEqual((await t.call(c, { sectionId: 'x', csvText: 'a', dryRun: true, id: 'x' })).error.code, 'UNAUTHORIZED', c);
  }
  t.ctx.session.studentId = 'x';
  assert.strictEqual((await t.call('teacher:listSections')).error.code, 'UNAUTHORIZED');
});

test('first-run setup once only; recovery key hashed; password hashed; no credentials in responses', async () => {
  const t = setup();
  assert.strictEqual((await t.call('auth:status')).data.needsSetup, true);
  const r = await setupTeacher(t);
  assert.match(r.data.recoveryKey, /^[0-9A-F]{5}(-[0-9A-F]{5}){3}$/);
  const row = t.db.prepare('SELECT * FROM teachers').get();
  assert.ok(row.password_hash.startsWith('scrypt$') && !row.password_hash.includes('secret1'));
  assert.ok(row.recovery_hash.startsWith('scrypt$') && !row.recovery_hash.includes(r.data.recoveryKey));
  assert.strictEqual((await setupTeacher(t)).error.code, 'FORBIDDEN');
  assert.ok(!JSON.stringify(await t.call('auth:status')).includes('hash'));
});

test('login: wrong password, lockout after five, correct login, logout', async () => {
  const t = setup(); await setupTeacher(t); await t.call('auth:logout');
  assert.strictEqual((await t.call('auth:login', { username: 'sita', password: 'nope!!' })).error.messageKey, 'auth.wrong');
  for (let i = 0; i < 4; i++) await t.call('auth:login', { username: 'sita', password: 'nope!!' });
  assert.strictEqual((await t.call('auth:login', { username: 'sita', password: 'secret1' })).error.messageKey, 'auth.locked');
  const t2 = setup(); await setupTeacher(t2); await t2.call('auth:logout');
  assert.ok((await t2.call('auth:login', { username: 'SITA', password: 'secret1' })).ok);
  assert.ok((await t2.call('teacher:listSections')).ok);
  await t2.call('auth:logout');
  assert.strictEqual((await t2.call('teacher:listSections')).error.code, 'UNAUTHORIZED');
});

test('session expires after inactivity', async () => {
  const t = setup({ teacherIdleMs: 50 }); await setupTeacher(t);
  assert.ok((await t.call('teacher:listSections')).ok);
  await new Promise((r) => setTimeout(r, 80));
  assert.strictEqual((await t.call('teacher:listSections')).error.code, 'UNAUTHORIZED');
});

test('recovery key resets password once and issues a new key; second admin can be added', async () => {
  const t = setup(); const { data } = await setupTeacher(t); await t.call('auth:logout');
  assert.strictEqual((await t.call('auth:resetWithRecoveryKey', { username: 'sita', recoveryKey: 'AAAAA-BBBBB-CCCCC-DDDDD', newPassword: 'newpass1' })).error.messageKey, 'auth.badRecovery');
  const r = await t.call('auth:resetWithRecoveryKey', { username: 'sita', recoveryKey: data.recoveryKey.toLowerCase(), newPassword: 'newpass1' });
  assert.ok(r.ok && r.data.recoveryKey !== data.recoveryKey);
  assert.strictEqual((await t.call('auth:resetWithRecoveryKey', { username: 'sita', recoveryKey: data.recoveryKey, newPassword: 'again11' })).ok, false);
  assert.ok((await t.call('auth:login', { username: 'sita', password: 'newpass1' })).ok);
  assert.ok((await t.call('auth:addAdmin', { name: 'Ram', username: 'ram', password: 'ramram1' })).ok);
  assert.strictEqual((await t.call('auth:addAdmin', { name: 'Ram', username: 'ram', password: 'ramram1' })).error.messageKey, 'auth.usernameTaken');
});

test('CSV import: 40 rows with 2 bad rows imports 38 and reports the 2', async () => {
  const t = setup(); await setupTeacher(t);
  const sec = (await t.call('teacher:createSection', { classLevelId: 'class-4', name: 'a' })).data.id;
  assert.strictEqual((await t.call('teacher:createSection', { classLevelId: 'class-4', name: 'A' })).error.messageKey, 'teacher.sectionExists');
  const lines = ['roll_number,name'];
  for (let i = 1; i <= 40; i++) lines.push(`${i},Student ${i}`);
  lines[5] = '5,';          // missing name (line 6)
  lines[10] = '3,Duplicate'; // duplicate roll (line 11)
  const csv = lines.join('\r\n');
  const dry = (await t.call('teacher:importCsv', { sectionId: sec, csvText: csv, dryRun: true })).data;
  assert.strictEqual(dry.valid, 38); assert.strictEqual(dry.imported, 0);
  assert.strictEqual(t.db.prepare('SELECT COUNT(*) c FROM students').get().c, 0);
  const real = (await t.call('teacher:importCsv', { sectionId: sec, csvText: csv, dryRun: false })).data;
  assert.strictEqual(real.imported, 38);
  assert.deepStrictEqual(real.errors.map((e) => [e.line, e.reason]), [[6, 'csv.missing'], [11, 'csv.duplicate']]);
  assert.strictEqual((await t.call('teacher:listStudents', { sectionId: sec, search: 'student 3' })).data.length, 11);
});

test('duplicate roll, archive hides from picker, edit student', async () => {
  const t = setup(); await setupTeacher(t);
  const sec = (await t.call('teacher:createSection', { classLevelId: 'class-4', name: 'A' })).data.id;
  const s1 = (await t.call('teacher:addStudent', { sectionId: sec, displayName: 'Asha', rollNumber: '1' })).data.id;
  assert.strictEqual((await t.call('teacher:addStudent', { sectionId: sec, displayName: 'X', rollNumber: '1' })).error.messageKey, 'teacher.rollExists');
  await t.call('teacher:updateStudent', { id: s1, displayName: 'Asha K' });
  assert.strictEqual((await t.call('students:listRollNumbers', { sectionId: sec })).data[0].displayName, 'Asha K');
  await t.call('teacher:updateStudent', { id: s1, status: 'archived' });
  assert.strictEqual((await t.call('students:listRollNumbers', { sectionId: sec })).data.length, 0);
});

async function playOne(t, sec, roll, moduleId, wrongQuestion) {
  await t.call('students:enter', { sectionId: sec, rollNumber: roll });
  const s = (await t.call('learning:startAttempt', { moduleId })).data;
  for (const q of s.questions) {
    const rows = t.db.prepare('SELECT id, is_correct FROM question_options WHERE question_id = ?').all(q.id).map((o) => ({ id: o.id.slice(q.id.length + 1), c: o.is_correct }));
    const pick = q.type === 'multi' ? rows.filter((r) => r.c) : [q.id === wrongQuestion ? rows.find((r) => !r.c) : rows.find((r) => r.c)];
    await t.call('learning:submitAnswer', { attemptId: s.attemptId, questionId: q.id, response: { optionIds: pick.map((p) => p.id) } });
  }
  return (await t.call('learning:finishAttempt', { attemptId: s.attemptId })).data;
}

test('results match raw attempts; reteach list reflects new attempts immediately', async () => {
  const t = setup(); await setupTeacher(t);
  const sec = (await t.call('teacher:createSection', { classLevelId: 'class-4', name: 'A' })).data.id;
  for (const [i, n] of [[1, 'Asha'], [2, 'Ravi']]) await t.call('teacher:addStudent', { sectionId: sec, displayName: n, rollNumber: String(i) });
  const M = 'class-4-safe-water-01';
  await playOne(t, sec, '1', M, null);
  const before = (await t.call('teacher:reteach', { sectionId: sec })).data;
  assert.deepStrictEqual(before.questions, []); // everyone correct so far
  await playOne(t, sec, '2', M, 'c4-sw-001'); await t.call('students:leave');
  const after = (await t.call('teacher:reteach', { sectionId: sec })).data;
  assert.strictEqual(after.questions[0].questionId, 'c4-sw-001');
  assert.strictEqual(after.questions[0].percentCorrect, 50);
  assert.strictEqual(after.modules[0].attempts, 2);
  const res = (await t.call('teacher:sectionResults', { sectionId: sec })).data;
  const raw = t.db.prepare("SELECT s.display_name n, MAX(a.score) sc FROM attempts a JOIN students s ON s.id = a.student_id GROUP BY s.id ORDER BY s.display_name").all();
  assert.strictEqual(res.length, 2);
  assert.strictEqual(res[0].avgPercent, Math.round((100 * raw[0].sc) / 60));
  assert.strictEqual(res[0].completed, 1);
  const detail = (await t.call('teacher:studentResults', { studentId: t.db.prepare("SELECT id FROM students WHERE display_name='Asha'").get().id })).data;
  assert.deepStrictEqual(detail.map((d) => [d.moduleId, d.status, d.attempts]), [[M, 'completed', 1]]);
});

test('class habit tick stored with date and recorded_by; export CSV escapes formulas and has BOM', async () => {
  const t = setup(); await setupTeacher(t);
  const sec = (await t.call('teacher:createSection', { classLevelId: 'class-4', name: 'A' })).data.id;
  await t.call('teacher:addStudent', { sectionId: sec, displayName: '=HYPERLINK("x")', rollNumber: '1' });
  const today = new Date().toISOString().slice(0, 10);
  assert.ok((await t.call('teacher:logClassHabit', { sectionId: sec, habitId: 'handwash-before-eating', date: today, done: true })).ok);
  await t.call('teacher:logClassHabit', { sectionId: sec, habitId: 'handwash-before-eating', date: today, done: false });
  const log = t.db.prepare('SELECT * FROM habit_logs').all();
  assert.strictEqual(log.length, 1); assert.strictEqual(log[0].done, 0); assert.ok(log[0].recorded_by);
  assert.strictEqual((await t.call('teacher:habitReport', { sectionId: sec })).data.rows[0].date, today);
  let written;
  const out = path.join(t.dir, 'r.csv');
  t.ctx.dialog = { showSaveDialog: async () => ({ canceled: false, filePath: out }) };
  assert.ok((await t.call('teacher:exportResults', { sectionId: sec })).data.saved);
  written = fs.readFileSync(out, 'utf8');
  assert.ok(written.startsWith('\uFEFF')); assert.ok(written.includes("'=HYPERLINK"));
});

test('manual backup verifies; tampered backup refused; staged restore swaps DB and keeps a safety copy', async () => {
  const t = setup(); await setupTeacher(t);
  const sec = (await t.call('teacher:createSection', { classLevelId: 'class-4', name: 'A' })).data.id;
  await t.call('teacher:addStudent', { sectionId: sec, displayName: 'Asha', rollNumber: '1' });
  const file = path.join(t.dir, 'b.db');
  const meta = await backup.manualBackup({ db: t.db, destFile: file, version: '1', deviceId: 'd' });
  assert.strictEqual(meta.counts.students, 1);
  assert.ok(backup.verifyBackup(file));
  // new data after the backup should disappear on restore
  await t.call('teacher:addStudent', { sectionId: sec, displayName: 'Ravi', rollNumber: '2' });
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ha-r-'));
  const dbPath = path.join(dataDir, 'hygiene.db');
  await t.db.backup(dbPath);
  backup.stageRestore({ file, dataDir });
  assert.ok(backup.applyPendingRestore({ dbPath, dataDir, backupDir: path.join(dataDir, 'backups') }));
  const restored = openDatabase(dbPath);
  assert.strictEqual(restored.prepare('SELECT COUNT(*) c FROM students').get().c, 1);
  assert.ok(fs.readdirSync(path.join(dataDir, 'backups')).some((f) => f.startsWith('pre-restore-')));
  const bad = path.join(t.dir, 'bad.db'); fs.copyFileSync(file, bad); fs.copyFileSync(file + '.json', bad + '.json');
  fs.appendFileSync(bad, 'junk');
  assert.throws(() => backup.verifyBackup(bad), { code: 'BACKUP_CHECKSUM' });
  fs.writeFileSync(path.join(t.dir, 'notdb.db'), 'hello');
  assert.throws(() => backup.verifyBackup(path.join(t.dir, 'notdb.db')), { code: 'BACKUP_INVALID' });
});
