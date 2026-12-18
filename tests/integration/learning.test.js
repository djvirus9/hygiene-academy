const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { openDatabase } = require('../../src/main/db/database');
const { registerIpc } = require('../../src/main/ipc');
const { indexContent } = require('../../src/main/services/content');

const CONTENT = path.join(__dirname, '..', '..', 'content');

function setup() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ha-learn-'));
  const db = openDatabase(path.join(dir, 't.db'));
  const roots = [CONTENT];
  indexContent(db, roots, null);
  const ctx = { db, deviceId: 'dev1', appVersion: 't', contentRoots: roots, showDrafts: true, checkSender: () => true, session: { studentId: null, teacher: null } };
  const handlers = new Map();
  registerIpc({ handle: (c, f) => handlers.set(c, f) }, ctx, null);
  const call = (c, i) => handlers.get(c)({}, i);
  db.prepare("INSERT INTO sections (id, class_level_id, academic_year_id, name) VALUES ('sec4','class-4','ay-default','A')").run();
  const add = (id, roll) => db.prepare("INSERT INTO students (id, display_name, roll_number, section_id, device_id, created_at, updated_at) VALUES (?, 'Asha', ?, 'sec4', 'd', 'x', 'x')").run(id, roll);
  add('st1', '1'); add('st2', '2');
  return { db, ctx, call, add };
}

/** Play a module: answer every question using the DB's answer key. */
async function playModule(t, moduleId, { wrongFirst = new Set() } = {}) {
  const start = (await t.call('learning:startAttempt', { moduleId })).data;
  for (const q of start.questions) {
    const rows = t.db.prepare('SELECT id, is_correct, order_index FROM question_options WHERE question_id = ?').all(q.id).map((o) => ({ ...o, id: o.id.slice(q.id.length + 1) }));
    const right = q.type === 'sequence' ? { order: rows.sort((a, b) => a.order_index - b.order_index).map((o) => o.id) } : { optionIds: rows.filter((o) => o.is_correct).map((o) => o.id) };
    if (wrongFirst.has(q.id)) {
      const wrong = q.type === 'sequence' ? { order: right.order.slice().reverse() } : { optionIds: [rows.find((o) => !o.is_correct).id] };
      const r = (await t.call('learning:submitAnswer', { attemptId: start.attemptId, questionId: q.id, response: wrong })).data;
      assert.strictEqual(r.isCorrect, false); assert.ok(r.canRetry); assert.strictEqual(r.correct, undefined);
    }
    await t.call('learning:submitAnswer', { attemptId: start.attemptId, questionId: q.id, response: right });
  }
  return { start, fin: (await t.call('learning:finishAttempt', { attemptId: start.attemptId })).data };
}

test('index is idempotent and lists modules; questions hide the answer key', async () => {
  const t = setup();
  const again = indexContent(t.db, [CONTENT], null);
  assert.strictEqual(again.indexed, 0); assert.strictEqual(again.unchanged, 2);
  const mods = (await t.call('content:listModules', { classLevelId: 'class-4' })).data;
  assert.strictEqual(mods.length, 2);
  await t.call('students:enter', { sectionId: 'sec4', rollNumber: '1' });
  const s = (await t.call('learning:startAttempt', { moduleId: 'class-4-handwashing-01' })).data;
  assert.strictEqual(s.questions.length, 6);
  assert.ok(!JSON.stringify(s.questions).includes('correct'));
  assert.ok(!JSON.stringify(s.questions).includes('"order"'));
});

test('learning requires a student session', async () => {
  const t = setup();
  assert.strictEqual((await t.call('learning:getProgress')).error.code, 'UNAUTHORIZED');
});

test('full quiz: scoring in main, points once, progress, garden, badge idempotent', async () => {
  const t = setup();
  assert.strictEqual((await t.call('students:enter', { sectionId: 'sec4', rollNumber: '1' })).data.profile.band, 'B');
  const { fin } = await playModule(t, 'class-4-handwashing-01');
  assert.strictEqual(fin.score, 70); assert.strictEqual(fin.maxScore, 70); assert.ok(fin.passed);
  assert.deepStrictEqual(fin.newBadges.map((b) => b.id), ['achiever']);
  assert.deepStrictEqual(fin.garden, { itemId: 'hand', stage: 1 });
  assert.strictEqual(t.db.prepare("SELECT total_points p FROM students WHERE id='st1'").get().p, 70);
  // second perfect run: no duplicate badge, no extra points, garden unchanged
  const again = (await playModule(t, 'class-4-handwashing-01')).fin;
  assert.deepStrictEqual(again.newBadges, []); assert.strictEqual(again.pointsEarned, 0); assert.strictEqual(again.garden, null);
  assert.strictEqual(t.db.prepare("SELECT total_points p FROM students WHERE id='st1'").get().p, 70);
  assert.strictEqual(t.db.prepare("SELECT COUNT(*) c FROM student_badges WHERE student_id='st1' AND badge_id='achiever'").get().c, 1);
  const prog = (await t.call('learning:getProgress')).data;
  assert.deepStrictEqual(prog.map((p) => [p.moduleId, p.status, p.bestScore]), [['class-4-handwashing-01', 'completed', 70]]);
});

test('retry gives half points; second wrong reveals and locks; locked question rejects', async () => {
  const t = setup();
  await t.call('students:enter', { sectionId: 'sec4', rollNumber: '1' });
  const { fin } = await playModule(t, 'class-4-safe-water-01', { wrongFirst: new Set(['c4-sw-001']) });
  assert.strictEqual(fin.score, 5 + 10 + 10 + 20 + 10);
  const s = (await t.call('learning:startAttempt', { moduleId: 'class-4-safe-water-01' })).data;
  const q = s.questions.find((x) => x.id === 'c4-sw-001');
  const rows = t.db.prepare('SELECT id, is_correct FROM question_options WHERE question_id = ?').all(q.id);
  const wrongId = rows.find((o) => !o.is_correct).id.split(':')[1];
  const sub = (id) => t.call('learning:submitAnswer', { attemptId: s.attemptId, questionId: q.id, response: { optionIds: [id] } });
  assert.ok((await sub(wrongId)).data.canRetry);
  const second = (await sub(wrongId)).data;
  assert.strictEqual(second.canRetry, false); assert.ok(second.correct.optionIds.length === 1); assert.ok(second.explanation.hi);
  assert.strictEqual((await sub(wrongId)).error.code, 'CONFLICT');
});

test('invalid answers rejected; score cannot be forged; other student cannot use attempt', async () => {
  const t = setup();
  await t.call('students:enter', { sectionId: 'sec4', rollNumber: '1' });
  const s = (await t.call('learning:startAttempt', { moduleId: 'class-4-safe-water-01' })).data;
  const q = s.questions[0];
  assert.strictEqual((await t.call('learning:submitAnswer', { attemptId: s.attemptId, questionId: q.id, response: { optionIds: ['zzz'] } })).error.code, 'VALIDATION');
  assert.strictEqual((await t.call('learning:submitAnswer', { attemptId: s.attemptId, questionId: q.id, response: { optionIds: ['a'] }, score: 999 })).error.code, 'VALIDATION');
  const fin = (await t.call('learning:finishAttempt', { attemptId: s.attemptId })).data;
  assert.strictEqual(fin.score, 0);
  await t.call('students:enter', { sectionId: 'sec4', rollNumber: '2' });
  assert.strictEqual((await t.call('learning:finishAttempt', { attemptId: s.attemptId })).error.code, 'NOT_FOUND');
});

test('PIN: hashed, wrong attempts counted, lockout after five survives reload', async () => {
  const t = setup();
  await t.call('students:enter', { sectionId: 'sec4', rollNumber: '1' });
  assert.ok((await t.call('students:setPin', { pin: 'star-moon-sun-fish' })).ok);
  assert.ok(!t.db.prepare("SELECT pin_hash h FROM students WHERE id='st1'").get().h.includes('star'));
  await t.call('students:leave');
  const e = (await t.call('students:enter', { sectionId: 'sec4', rollNumber: '1' })).data;
  assert.ok(e.pinRequired);
  for (let i = 0; i < 4; i++) assert.strictEqual((await t.call('students:verifyPin', { studentId: 'st1', pin: 'bad-pin-xx' })).error.messageKey, 'pin.wrong');
  assert.strictEqual((await t.call('students:verifyPin', { studentId: 'st1', pin: 'bad-pin-xx' })).error.messageKey, 'pin.locked');
  assert.strictEqual((await t.call('students:verifyPin', { studentId: 'st1', pin: 'star-moon-sun-fish' })).error.messageKey, 'pin.locked');
  assert.strictEqual((await t.call('students:enter', { sectionId: 'sec4', rollNumber: '1' })).error.messageKey, 'pin.locked');
});

test('habit log grows garden once per day, never shrinks; unknown roll is NOT_FOUND', async () => {
  const t = setup();
  assert.strictEqual((await t.call('students:enter', { sectionId: 'sec4', rollNumber: '99' })).error.messageKey, 'student.notFound');
  await t.call('students:enter', { sectionId: 'sec4', rollNumber: '1' });
  assert.ok((await t.call('learning:logHabit', { habitId: 'brush-teeth', done: true })).data.garden);
  assert.strictEqual((await t.call('learning:logHabit', { habitId: 'brush-teeth', done: true })).data.garden, null);
  assert.deepStrictEqual((await t.call('learning:getGarden')).data, [{ itemId: 'habits', stage: 1 }]);
});

test('self-registration only when enabled; video position resumes', async () => {
  const t = setup();
  assert.strictEqual((await t.call('students:selfRegister', { sectionId: 'sec4', displayName: 'Ravi' })).error.messageKey, 'student.registrationOff');
  t.db.prepare("UPDATE settings SET value='on' WHERE key='allow_self_registration'").run();
  const r = (await t.call('students:selfRegister', { sectionId: 'sec4', displayName: 'Ravi' })).data;
  assert.strictEqual(r.profile.rollNumber, '3');
  await t.call('learning:saveVideoPosition', { moduleId: 'class-4-handwashing-01', seconds: 3 });
  assert.strictEqual((await t.call('learning:getVideoPosition', { moduleId: 'class-4-handwashing-01' })).data.seconds, 3);
});

test('removing a module folder retires it on re-index', () => {
  const t = setup();
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ha-c-'));
  fs.cpSync(CONTENT, dir, { recursive: true });
  const db2 = openDatabase(path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'ha-d-')), 'x.db'));
  assert.strictEqual(indexContent(db2, [dir], null).indexed, 2);
  fs.rmSync(path.join(dir, 'class-4/module-02-safe-water'), { recursive: true });
  const s = indexContent(db2, [dir], null);
  assert.strictEqual(s.retired, 1);
  assert.strictEqual(db2.prepare("SELECT status FROM modules WHERE id='class-4-safe-water-01'").get().status, 'retired');
});
