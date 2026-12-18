const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const zlib = require('node:zlib');
const { execFileSync } = require('node:child_process');
const Database = require('better-sqlite3');
const { openDatabase } = require('../../src/main/db/database');
const { registerIpc } = require('../../src/main/ipc');
const { indexContent } = require('../../src/main/services/content');
const { validateContent } = require('../../src/main/services/content-validator');
const backup = require('../../src/main/services/backup');
const authoring = require('../../src/main/services/authoring');
const ops = require('../../src/main/services/ops');
const { importPack } = require('../../src/main/services/pack');
const { openWithRecovery } = require('../../src/main/services/recovery');

const CONTENT = path.join(__dirname, '..', '..', 'content');
const HAS_FFMPEG = require('node:child_process').spawnSync('ffmpeg', ['-version']).status === 0;
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'ha-p45-'));

function setup({ showDrafts = true } = {}) { // draft *pack* content visible like dev; teacher drafts are never visible
  const dir = tmp();
  const user = path.join(dir, 'content'); fs.mkdirSync(user);
  const db = openDatabase(path.join(dir, 't.db'));
  const roots = [CONTENT, user];
  indexContent(db, roots, null);
  const ctx = { db, dir, deviceId: `dev-${path.basename(dir)}`, appVersion: '9.9.9', contentRoots: roots, showDrafts, checkSender: () => true,
    session: { studentId: null, teacher: null }, paths: { dataDir: dir, userContentDir: user }, dialog: {} };
  const handlers = new Map();
  registerIpc({ handle: (c, f) => handlers.set(c, f) }, ctx, null);
  const call = async (c, i) => handlers.get(c)({}, i);
  return { db, ctx, dir, user, call };
}
const login = async (t) => { await t.call('auth:setupFirstTeacher', { name: 'Sita', username: 'sita', password: 'secret1' }); };
const section = async (t, cls = 'class-4', name = 'A') => (await t.call('teacher:createSection', { classLevelId: cls, name })).data.id;
const addStudent = async (t, sec, roll, name) => (await t.call('teacher:addStudent', { sectionId: sec, rollNumber: roll, displayName: name })).data.id;
const Q = (over = {}) => ({ type: 'single', textHi: 'पीने का पानी कैसे रखें?', textEn: 'How to keep water?', points: 10,
  options: [{ textHi: 'ढककर', correct: true }, { textHi: 'खुला', correct: false }], ...over });

test('teacher module: draft is hidden from students, publish needs a question, unpublish hides but keeps history', async () => {
  const t = setup(); await login(t);
  const sec = await section(t); await addStudent(t, sec, '1', 'Asha');
  const m = (await t.call('teacher:createModule', { classLevelId: 'class-4', family: 'water', titleHi: 'मेरा पाठ', titleEn: 'My lesson' })).data.id;
  assert.strictEqual((await t.call('teacher:updateModule', { id: m, status: 'published' })).error.messageKey, 'author.needQuestion');
  assert.strictEqual((await t.call('teacher:saveQuestion', { moduleId: m, ...Q({ textHi: ' ' }) })).error.messageKey, 'author.hindiRequired');
  assert.strictEqual((await t.call('teacher:saveQuestion', { moduleId: m, ...Q({ options: [{ textHi: 'अ', correct: true }] }) })).error.code, 'VALIDATION');
  assert.strictEqual((await t.call('teacher:saveQuestion', { moduleId: m, ...Q({ options: [{ textHi: 'अ', correct: true }, { textHi: 'ब', correct: true }] }) })).error.messageKey, 'author.oneCorrect');
  const q = (await t.call('teacher:saveQuestion', { moduleId: m, ...Q() })).data.id;
  await t.call('students:enter', { sectionId: sec, rollNumber: '1' });
  assert.deepStrictEqual((await t.call('content:listModules', { classLevelId: 'class-4' })).data.map((x) => x.id).filter((x) => x === m), []); // draft hidden
  assert.strictEqual((await t.call('content:getModule', { id: m })).error.code, 'NOT_FOUND');
  assert.strictEqual((await t.call('learning:startAttempt', { moduleId: m })).error.code, 'NOT_FOUND');
  assert.ok((await t.call('teacher:updateModule', { id: m, status: 'published' })).ok);
  assert.ok((await t.call('content:listModules', { classLevelId: 'class-4' })).data.some((x) => x.id === m));
  // student plays it
  const s = (await t.call('learning:startAttempt', { moduleId: m })).data;
  assert.strictEqual(s.questions.length, 1);
  assert.ok(!JSON.stringify(s.questions).includes('correct'));
  const right = t.db.prepare('SELECT id FROM question_options WHERE question_id = ? AND is_correct = 1').get(q).id.split(':')[1];
  assert.ok((await t.call('learning:submitAnswer', { attemptId: s.attemptId, questionId: q, response: { optionIds: [right] } })).data.isCorrect);
  assert.strictEqual((await t.call('learning:finishAttempt', { attemptId: s.attemptId })).data.score, 10);
  // unpublish: hidden again, history kept
  await t.call('teacher:updateModule', { id: m, status: 'draft' });
  assert.ok(!(await t.call('content:listModules', { classLevelId: 'class-4' })).data.some((x) => x.id === m));
  assert.strictEqual(t.db.prepare('SELECT COUNT(*) c FROM attempts WHERE module_id = ?').get(m).c, 1);
  assert.strictEqual(t.db.prepare("SELECT status FROM progress WHERE module_id = ?").get(m).status, 'completed');
});

test('teacher question added to a pack module is seen by students; pack questions are read-only; duplicate, deactivate, reorder', async () => {
  const t = setup(); await login(t);
  const sec = await section(t); await addStudent(t, sec, '1', 'Asha');
  const M = 'class-4-safe-water-01';
  const id = (await t.call('teacher:saveQuestion', { moduleId: M, ...Q({ textHi: 'नया सवाल?' }) })).data.id;
  const list = (await t.call('teacher:listQuestions', { moduleId: M })).data;
  assert.strictEqual(list.length, 6);
  assert.ok(list.find((q) => q.id === id).editable && !list.find((q) => q.id === 'c4-sw-001').editable);
  assert.strictEqual((await t.call('teacher:setQuestionStatus', { id: 'c4-sw-001', status: 'inactive' })).error.messageKey, 'author.packReadOnly');
  assert.strictEqual((await t.call('teacher:saveQuestion', { id: 'c4-sw-001', moduleId: M, ...Q() })).error.messageKey, 'author.packReadOnly');
  await t.call('students:enter', { sectionId: sec, rollNumber: '1' });
  const hasNew = async () => (await t.call('learning:startAttempt', { moduleId: M, kind: 'quiz' })).data.questions.some((q) => q.id === id);
  assert.ok(await hasNew());
  const dup = (await t.call('teacher:duplicateQuestion', { id })).data.id;
  assert.notStrictEqual(dup, id);
  await t.call('teacher:setQuestionStatus', { id, status: 'inactive' });
  assert.ok(!(await hasNew()));
  await t.call('teacher:setQuestionStatus', { id, status: 'published' });
  const ids = (await t.call('teacher:listQuestions', { moduleId: M })).data.map((q) => q.id).reverse();
  await t.call('teacher:reorderQuestions', { moduleId: M, ids });
  assert.deepStrictEqual((await t.call('teacher:listQuestions', { moduleId: M })).data.map((q) => q.id), ids);
  // pack re-index must not wipe the teacher question
  indexContent(t.db, t.ctx.contentRoots, null);
  assert.ok((await t.call('teacher:listQuestions', { moduleId: M })).data.some((q) => q.id === id && q.status === 'published'));
});

test('teacher module files stay valid for the validator; export pack imports on another PC and passes the validator', async () => {
  const a = setup(); await login(a);
  const m = (await a.call('teacher:createModule', { classLevelId: 'class-5', family: 'hand', titleHi: 'हाथ', titleEn: 'Hands' })).data.id;
  await a.call('teacher:saveQuestion', { moduleId: m, ...Q() });
  await a.call('teacher:saveQuestion', { moduleId: m, ...Q({ type: 'sequence', textHi: 'क्रम लगाओ', options: [{ textHi: 'पहला' }, { textHi: 'दूसरा' }, { textHi: 'तीसरा' }] }) });
  await a.call('teacher:saveQuestion', { moduleId: m, ...Q({ type: 'multi', textHi: 'सही चुनो', options: [{ textHi: 'अ', correct: true }, { textHi: 'ब', correct: true }, { textHi: 'स' }] }) });
  await a.call('teacher:updateModule', { id: m, status: 'published' });
  assert.deepStrictEqual(validateContent(a.user), []);
  const out = path.join(a.dir, 'mine.zip');
  a.ctx.dialog = { showSaveDialog: async () => ({ canceled: false, filePath: out }) };
  assert.ok((await a.call('teacher:exportPack', { moduleIds: [m] })).data.saved);
  const b = setup(); await login(b);
  b.ctx.dialog = { showOpenDialog: async () => ({ canceled: false, filePaths: [out] }) };
  const prev = (await b.call('packs:preview')).data;
  assert.deepStrictEqual(prev.modules.map((x) => [x.id, x.status]), [[m, 'new']]);
  assert.ok((await b.call('packs:apply')).ok);
  const row = b.db.prepare('SELECT status, source FROM modules WHERE id = ?').get(m);
  assert.deepStrictEqual({ ...row }, { status: 'published', source: 'teacher' });
  assert.strictEqual(b.db.prepare("SELECT COUNT(*) c FROM questions WHERE module_id = ? AND status = 'published'").get(m).c, 3);
  assert.strictEqual((await b.call('packs:apply')).error.messageKey, 'pack.nothingPending');
  // re-importing a teacher-owned module is skipped, not overwritten
  const again = (await b.call('packs:preview')).data;
  assert.deepStrictEqual(again.conflicts.map((c) => c.id), [m]);
  // a pack module cannot be edited as a teacher module
  assert.strictEqual((await b.call('teacher:updateModule', { id: 'class-4-safe-water-01', titleHi: 'x' })).error.messageKey, 'author.packReadOnly');
});

test('media checks: wrong type, too big, stereo/high bitrate audio, unsafe SVG are refused with plain keys', { skip: !HAS_FFMPEG }, () => {
  const d = tmp();
  const w = (n, b) => { const f = path.join(d, n); fs.writeFileSync(f, b); return f; };
  const png = Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), Buffer.alloc(100)]);
  assert.strictEqual(authoring.checkMedia('image', w('a.png', png)).ext, 'png');
  assert.strictEqual(authoring.checkMedia('image', w('a.svg', '<svg xmlns="http://www.w3.org/2000/svg"><circle r="1"/></svg>')).ext, 'svg');
  const fails = (fn, key) => assert.throws(fn, (e) => e.messageKey === key, key);
  fails(() => authoring.checkMedia('image', w('evil.svg', '<svg xmlns="x"><script>alert(1)</script></svg>')), 'media.unsafeSvg');
  fails(() => authoring.checkMedia('image', w('x.png', 'not an image')), 'media.wrongType');
  fails(() => authoring.checkMedia('image', w('big.png', Buffer.concat([png, Buffer.alloc(3 * 1024 * 1024)]))), 'media.tooBig');
  const mono = path.join(d, 'm.mp3'); const stereo = path.join(d, 's.mp3');
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'lavfi', '-i', 'sine=d=1', '-ac', '1', '-b:a', '64k', mono]);
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'lavfi', '-i', 'sine=d=1', '-ac', '2', '-b:a', '128k', stereo]);
  assert.strictEqual(authoring.checkMedia('audio', mono).ext, 'mp3');
  fails(() => authoring.checkMedia('audio', stereo), 'media.audioSpec');
  fails(() => authoring.checkMedia('audio', w('fake.mp3', 'RIFFxxxx')), 'media.wrongType');
  fails(() => authoring.checkMedia('video', w('v.mp4', 'nope nope nope nope')), 'media.wrongType');
});

test('image question: needs an image, student receives its URL, imported file is served from teacher-media', { skip: !HAS_FFMPEG }, async () => {
  const t = setup(); await login(t);
  const sec = await section(t); await addStudent(t, sec, '1', 'Asha');
  const src = path.join(t.dir, 'pic.svg'); fs.writeFileSync(src, '<svg xmlns="http://www.w3.org/2000/svg"><rect width="4" height="4"/></svg>');
  t.ctx.dialog = { showOpenDialog: async () => ({ canceled: false, filePaths: [src] }) };
  const ref = (await t.call('teacher:importMedia', { kind: 'image' })).data.ref;
  assert.match(ref, /^teacher-media\/[0-9a-f-]{36}\.svg$/);
  const m = (await t.call('teacher:createModule', { classLevelId: 'class-4', family: 'hand', titleHi: 'चित्र' })).data.id;
  assert.strictEqual((await t.call('teacher:saveQuestion', { moduleId: m, ...Q({ type: 'image' }) })).error.messageKey, 'author.needImage');
  assert.strictEqual((await t.call('teacher:saveQuestion', { moduleId: m, ...Q({ type: 'image', imageRef: 'teacher-media/../../etc/passwd' }) })).error.messageKey, 'media.badRef');
  await t.call('teacher:saveQuestion', { moduleId: m, ...Q({ type: 'image', imageRef: ref }) });
  await t.call('teacher:updateModule', { id: m, status: 'published' });
  assert.deepStrictEqual(validateContent(t.user), []);
  await t.call('students:enter', { sectionId: sec, rollNumber: '1' });
  const q = (await t.call('learning:startAttempt', { moduleId: m })).data.questions[0];
  assert.match(q.image, /^app-media:\/\/content\/class-4\/.+\/media\/[0-9a-f-]{36}\.svg$/);
});

/* ---------------- results pack ---------------- */
async function playPerfect(t, sec, roll, moduleId) {
  await t.call('students:enter', { sectionId: sec, rollNumber: roll });
  const s = (await t.call('learning:startAttempt', { moduleId })).data;
  for (const q of s.questions) {
    const rows = t.db.prepare('SELECT id, is_correct, order_index FROM question_options WHERE question_id = ?').all(q.id).map((o) => ({ ...o, id: o.id.slice(q.id.length + 1) }));
    const resp = q.type === 'sequence' ? { order: rows.sort((a, b) => a.order_index - b.order_index).map((o) => o.id) } : { optionIds: rows.filter((o) => o.is_correct).map((o) => o.id) };
    await t.call('learning:submitAnswer', { attemptId: s.attemptId, questionId: q.id, response: resp });
  }
  return (await t.call('learning:finishAttempt', { attemptId: s.attemptId })).data;
}

test('results pack: merge is idempotent, never duplicates or deletes, conflicts reported, profile uses newer updated_at', async () => {
  const student = setup(); await login(student);
  const sec = await section(student); const s1 = await addStudent(student, sec, '1', 'Asha'); await addStudent(student, sec, '2', 'Ravi');
  await playPerfect(student, sec, '1', 'class-4-safe-water-01');
  await student.call('learning:logHabit', { habitId: 'brush-teeth', done: true });
  const pack = ops.exportResults(student.ctx);
  assert.ok(!zlib.gunzipSync(pack).toString().includes('pin_hash'));

  const teacher = setup(); await login(teacher);
  const dry = ops.importResults(teacher.ctx, pack, { dryRun: true });
  assert.strictEqual(dry.added.students, 2); assert.strictEqual(teacher.db.prepare('SELECT COUNT(*) c FROM students').get().c, 0);
  const first = ops.importResults(teacher.ctx, pack);
  assert.strictEqual(first.added.students, 2); assert.strictEqual(first.added.attempts, 1); assert.strictEqual(first.added.attempt_answers, 5);
  const counts = () => ['students', 'attempts', 'attempt_answers', 'progress', 'student_badges', 'garden_items', 'habit_logs', 'activity_events'].map((n) => teacher.db.prepare(`SELECT COUNT(*) c FROM ${n}`).get().c);
  const before = counts();
  const second = ops.importResults(teacher.ctx, pack);
  assert.deepStrictEqual(Object.values(second.added).every((n) => n === 0), true);
  assert.deepStrictEqual(counts(), before);
  assert.strictEqual(teacher.db.prepare('SELECT total_points p FROM students WHERE id = ?').get(s1).p, 60);
  // newer profile on the student PC wins; older does not
  student.db.prepare("UPDATE students SET display_name = 'Asha K', updated_at = '2099-01-01T00:00:00.000Z' WHERE id = ?").run(s1);
  ops.importResults(teacher.ctx, ops.exportResults(student.ctx));
  assert.strictEqual(teacher.db.prepare('SELECT display_name n FROM students WHERE id = ?').get(s1).n, 'Asha K');
  teacher.db.prepare("UPDATE students SET display_name = 'Teacher edit', updated_at = '2100-01-01T00:00:00.000Z' WHERE id = ?").run(s1);
  ops.importResults(teacher.ctx, ops.exportResults(student.ctx));
  assert.strictEqual(teacher.db.prepare('SELECT display_name n FROM students WHERE id = ?').get(s1).n, 'Teacher edit');
  // garden never shrinks on merge
  teacher.db.prepare("UPDATE garden_items SET stage = 5 WHERE student_id = ?").run(s1);
  ops.importResults(teacher.ctx, pack);
  assert.ok(teacher.db.prepare('SELECT MIN(stage) s FROM garden_items WHERE student_id = ?').get(s1).s >= 1);
  assert.strictEqual(teacher.db.prepare("SELECT stage FROM garden_items WHERE student_id = ? AND item_id = 'water'").get(s1).stage, 5);
  // roll conflict: a different student with the same roll already exists on the teacher PC
  const other = setup(); await login(other);
  const osec = await section(other); await addStudent(other, osec, '1', 'Someone else');
  const sect = other.db.prepare("SELECT id FROM sections").get().id;
  const r = ops.importResults(other.ctx, pack);
  assert.ok(r.skipped.students.some((x) => x.reason === 'roll-conflict'));
  assert.ok(sect);
  // garbage is refused
  assert.throws(() => ops.importResults(teacher.ctx, Buffer.from('nope')), (e) => e.messageKey === 'results.notPack');
});

test('results pack IPC: preview then apply through dialogs', async () => {
  const a = setup(); await login(a);
  const sec = await section(a); await addStudent(a, sec, '1', 'Asha');
  const file = path.join(a.dir, 'r.harp');
  a.ctx.dialog = { showSaveDialog: async () => ({ canceled: false, filePath: file }) };
  assert.ok((await a.call('results:export')).data.saved);
  const b = setup(); await login(b);
  b.ctx.dialog = { showOpenDialog: async () => ({ canceled: false, filePaths: [file] }) };
  assert.strictEqual((await b.call('results:apply')).error.messageKey, 'pack.nothingPending');
  assert.strictEqual((await b.call('results:preview')).data.added.students, 1);
  assert.strictEqual((await b.call('results:apply')).data.added.students, 1);
});

/* ---------------- rollover ---------------- */
test('rollover: promotes with clean progress, old year stays viewable, class 8 leaves, dry run changes nothing', async () => {
  const t = setup(); await login(t);
  const s4 = await section(t, 'class-4'); const s8 = await section(t, 'class-8');
  await addStudent(t, s4, '1', 'Asha'); await addStudent(t, s8, '1', 'Senior');
  await playPerfect(t, s4, '1', 'class-4-safe-water-01'); await t.call('students:leave');
  const cnt = () => [t.db.prepare('SELECT COUNT(*) c FROM students').get().c, t.db.prepare('SELECT COUNT(*) c FROM academic_years').get().c];
  const dry = (await t.call('year:rollover', { label: '2026-27', dryRun: true })).data;
  assert.deepStrictEqual([dry.promoted, dry.left], [1, 1]); assert.deepStrictEqual(cnt(), [2, 1]);
  const r = (await t.call('year:rollover', { label: '2026-27', dryRun: false })).data;
  assert.deepStrictEqual([r.promoted, r.left, r.sections], [1, 1, 1]);
  assert.strictEqual((await t.call('year:rollover', { label: '2026-27', dryRun: false })).error.messageKey, 'rollover.labelExists');
  // new year: Asha is now in class 5 with zero points and no progress
  const secs = (await t.call('teacher:listSections')).data.sections;
  const s5 = secs.find((s) => s.classLevelId === 'class-5');
  assert.ok(s5.isCurrent);
  const newAsha = (await t.call('teacher:listStudents', { sectionId: s5.id })).data;
  assert.strictEqual(newAsha.length, 1); assert.strictEqual(newAsha[0].totalPoints, 0);
  assert.strictEqual((await t.call('teacher:sectionResults', { sectionId: s5.id })).data[0].completed, 0);
  // old results remain viewable (old section, old student record)
  const old = (await t.call('teacher:sectionResults', { sectionId: s4 })).data;
  assert.strictEqual(old.length, 1); assert.strictEqual(old[0].completed, 1); assert.strictEqual(old[0].totalPoints, 60);
  // student picker only shows the current year
  assert.deepStrictEqual((await t.call('students:listSections', { classLevelId: 'class-4' })).data, []);
  assert.strictEqual((await t.call('students:listSections', { classLevelId: 'class-5' })).data.length, 1);
  // non-admin cannot roll over: second teacher is an admin too, so check the guard through the session role
  t.ctx.session.teacher.role = 'teacher';
  assert.strictEqual((await t.call('year:rollover', { label: '2027-28', dryRun: true })).error.code, 'FORBIDDEN');
});

/* ---------------- assessment ---------------- */
test('pre/post assessment: pre-check gives no points, shows gain in the class report, only offered once before first quiz', async () => {
  const t = setup(); await login(t);
  const sec = await section(t); await addStudent(t, sec, '1', 'Asha'); await addStudent(t, sec, '2', 'Ravi');
  const M = 'class-4-safe-water-01';
  await t.call('teacher:setAssessment', { moduleId: M, on: true });
  await t.call('students:enter', { sectionId: sec, rollNumber: '1' });
  assert.deepStrictEqual((await t.call('learning:assessmentStatus', { moduleId: M })).data, { enabled: true, preAvailable: true });
  // Asha scores 0 on the pre-check (answers one wrong), then perfect on the quiz
  const pre = (await t.call('learning:startAttempt', { moduleId: M, kind: 'pre' })).data;
  const q = pre.questions[0];
  const wrong = t.db.prepare('SELECT id FROM question_options WHERE question_id = ? AND is_correct = 0').get(q.id).id.split(':')[1];
  await t.call('learning:submitAnswer', { attemptId: pre.attemptId, questionId: q.id, response: { optionIds: [wrong] } });
  const fin = (await t.call('learning:finishAttempt', { attemptId: pre.attemptId })).data;
  assert.ok(fin.pre); assert.strictEqual(fin.pointsEarned, 0); assert.deepStrictEqual(fin.newBadges, []);
  assert.strictEqual(t.db.prepare('SELECT total_points p FROM students WHERE display_name = ?').get('Asha').p, 0);
  assert.strictEqual(t.db.prepare('SELECT COUNT(*) c FROM progress').get().c, 0);
  assert.strictEqual((await t.call('learning:startAttempt', { moduleId: M, kind: 'pre' })).error.messageKey, 'assess.notAvailable');
  await playPerfect(t, sec, '1', M);
  const rep = (await t.call('teacher:assessmentReport', { sectionId: sec })).data;
  assert.strictEqual(rep.length, 1);
  assert.deepStrictEqual([rep[0].n, rep[0].avgPre, rep[0].avgPost, rep[0].change], [1, 0, 100, 100]);
  // Ravi does the quiz first: pre-check no longer offered
  await t.call('students:enter', { sectionId: sec, rollNumber: '2' });
  await playPerfect(t, sec, '2', M);
  assert.strictEqual((await t.call('learning:assessmentStatus', { moduleId: M })).data.preAvailable, false);
  // module without assessment refuses pre
  assert.strictEqual((await t.call('learning:startAttempt', { moduleId: 'class-4-handwashing-01', kind: 'pre' })).error.messageKey, 'assess.notAvailable');
});

/* ---------------- encrypted backup, recovery, device settings ---------------- */
test('password-protected backup: opens with the right password, wrong/missing password fail cleanly, plain text is not in the file', async () => {
  const t = setup(); await login(t);
  const sec = await section(t); await addStudent(t, sec, '1', 'SecretNameXYZ');
  const file = path.join(t.dir, 'enc.db');
  const meta = await backup.manualBackup({ db: t.db, destFile: file, version: '1', deviceId: 'd', password: 'correct horse' });
  assert.ok(meta.encrypted); assert.ok(backup.isEncrypted(file));
  assert.ok(!fs.readFileSync(file).includes('SecretNameXYZ'));
  assert.throws(() => backup.verifyBackup(file), { code: 'BACKUP_NEEDS_PASSWORD' });
  assert.throws(() => backup.verifyBackup(file, 'wrong'), { code: 'BACKUP_PASSWORD' });
  assert.ok(backup.verifyBackup(file, 'correct horse'));
  const data = tmp();
  backup.stageRestore({ file, dataDir: data, password: 'correct horse' });
  const dbPath = path.join(data, 'hygiene.db');
  assert.ok(backup.applyPendingRestore({ dbPath, dataDir: data, backupDir: path.join(data, 'backups') }));
  assert.strictEqual(openDatabase(dbPath).prepare("SELECT display_name n FROM students").get().n, 'SecretNameXYZ');
  assert.strictEqual(fs.existsSync(path.join(data, 'restore-pending.db')), false);
  const tampered = path.join(t.dir, 'tamper.db'); fs.copyFileSync(file, tampered); const b = fs.readFileSync(tampered); b[b.length - 1] ^= 0xff; fs.writeFileSync(tampered, b);
  assert.throws(() => backup.verifyBackup(tampered, 'correct horse'), { code: 'BACKUP_PASSWORD' });
});

test('disaster recovery drill: PC A fails, USB backup restored on PC B reproduces students, progress and badges exactly', async () => {
  const a = setup(); await login(a);
  const sec = await section(a); await addStudent(a, sec, '1', 'Asha');
  await playPerfect(a, sec, '1', 'class-4-handwashing-01');
  const usb = path.join(a.dir, 'usb.db');
  await backup.manualBackup({ db: a.db, destFile: usb, version: '1', deviceId: 'a' });
  const snapshot = (db) => JSON.stringify(['students', 'progress', 'student_badges', 'attempts', 'attempt_answers', 'garden_items'].map((n) => db.prepare(`SELECT * FROM ${n} ORDER BY 1, 2`).all()));
  const want = snapshot(a.db);
  const dataB = tmp();
  backup.stageRestore({ file: usb, dataDir: dataB });
  backup.applyPendingRestore({ dbPath: path.join(dataB, 'hygiene.db'), dataDir: dataB, backupDir: path.join(dataB, 'backups') });
  const b = openDatabase(path.join(dataB, 'hygiene.db'));
  assert.strictEqual(snapshot(b), want);
  assert.ok(b.prepare('SELECT COUNT(*) c FROM student_badges').get().c >= 1);
});

test('corrupt database: app offers the newest good automatic backup, keeps the broken file aside', async () => {
  const dir = tmp();
  const paths = { dataDir: dir, dbPath: path.join(dir, 'hygiene.db'), backupDir: path.join(dir, 'backups') };
  const db = openDatabase(paths.dbPath);
  db.prepare("INSERT INTO sections (id, class_level_id, academic_year_id, name) VALUES ('s','class-4','ay-default','A')").run();
  await backup.autoBackup({ db, backupDir: paths.backupDir, now: new Date('2025-01-02T00:00:00Z') });
  db.close();
  fs.writeFileSync(paths.dbPath, 'this is not a database at all');
  for (const x of ['-wal', '-shm']) fs.rmSync(paths.dbPath + x, { force: true });
  let asked = 0;
  const re = openWithRecovery({ paths, open: () => openDatabase(paths.dbPath), ask: () => { asked++; return true; } });
  assert.strictEqual(asked, 1);
  assert.strictEqual(re.prepare('SELECT COUNT(*) c FROM sections').get().c, 1);
  assert.ok(fs.readdirSync(paths.backupDir).some((f) => f.startsWith('pre-restore-')));
  // user declines: error is rethrown and nothing is touched
  fs.writeFileSync(paths.dbPath, 'broken again'); re.close();
  assert.throws(() => openWithRecovery({ paths, open: () => openDatabase(paths.dbPath), ask: () => false }));
  assert.strictEqual(fs.readFileSync(paths.dbPath, 'utf8'), 'broken again');
  // no backups at all: error, no prompt
  const empty = tmp();
  let prompted = false;
  assert.throws(() => openWithRecovery({ paths: { dataDir: empty, dbPath: path.join(empty, 'x.db'), backupDir: path.join(empty, 'b') }, open: () => { throw new Error('x'); }, ask: () => { prompted = true; return true; } }));
  assert.strictEqual(prompted, false);
});

test('device settings: admin only, allow-listed keys, validated values, kiosk callback fires', async () => {
  const t = setup(); await login(t);
  let kiosk = null; t.ctx.applyKiosk = (on) => { kiosk = on; };
  assert.ok((await t.call('teacher:setDeviceSetting', { key: 'kiosk_mode', value: 'on' })).ok);
  assert.strictEqual(kiosk, true);
  assert.strictEqual((await t.call('teacher:setDeviceSetting', { key: 'kiosk_mode', value: 'maybe' })).error.code, 'VALIDATION');
  assert.strictEqual((await t.call('teacher:setDeviceSetting', { key: 'device_id', value: 'x' })).error.code, 'FORBIDDEN');
  assert.strictEqual((await t.call('teacher:setDeviceSetting', { key: 'inactivity_timeout_sec', value: '5' })).error.code, 'VALIDATION');
  assert.strictEqual((await t.call('teacher:getDeviceSettings')).data.kiosk_mode, 'on');
  assert.strictEqual((await t.call('app:getSettings')).data.kiosk_mode, 'on');
});
