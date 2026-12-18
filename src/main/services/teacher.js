'use strict';
const crypto = require('node:crypto');
const { AppError } = require('../../shared/result');
const passwords = require('./passwords');
const events = require('./events');
const { getSetting } = require('./students');

const now = () => new Date().toISOString();
const MAX_FAILS = 5;
const LOCK_MS = 30 * 1000;

function newRecoveryKey() {
  const raw = crypto.randomBytes(10).toString('hex').toUpperCase(); // 20 hex chars
  return raw.match(/.{5}/g).join('-');
}

const needsSetup = (db) => db.prepare('SELECT COUNT(*) c FROM teachers').get().c === 0;

function status(ctx) {
  const t = ctx.session.teacher;
  return { needsSetup: needsSetup(ctx.db), loggedIn: !!t, role: t ? t.role : null, name: t ? t.name : null };
}

function createTeacher(ctx, { name, username, password, role }) {
  const id = crypto.randomUUID();
  const key = newRecoveryKey();
  const t = now();
  try {
    ctx.db.prepare('INSERT INTO teachers (id, name, username, password_hash, recovery_hash, role, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
      .run(id, name.trim(), username.trim().toLowerCase(), passwords.hash(password), passwords.hash(key), role, t, t);
  } catch (e) {
    if (String(e.message).includes('UNIQUE')) throw new AppError('CONFLICT', 'auth.usernameTaken');
    throw e;
  }
  return { id, recoveryKey: key };
}

function setupFirst(ctx, input) {
  if (!needsSetup(ctx.db)) throw new AppError('FORBIDDEN', 'error.forbidden');
  const { id, recoveryKey } = createTeacher(ctx, { ...input, role: 'admin' });
  ctx.session.teacher = { id, role: 'admin', name: input.name.trim(), lastActive: Date.now() };
  events.record(ctx, 'teacher.setup', null, { teacherId: id });
  return { recoveryKey };
}

function login(ctx, { username, password }) {
  const u = username.trim().toLowerCase();
  const fails = ctx.loginFails || (ctx.loginFails = new Map()); // username -> { n, until }
  const f = fails.get(u) || { n: 0, until: 0 };
  if (f.until > Date.now()) throw new AppError('FORBIDDEN', 'auth.locked', { seconds: Math.ceil((f.until - Date.now()) / 1000) });
  const row = ctx.db.prepare('SELECT * FROM teachers WHERE username = ?').get(u);
  // Always run a hash comparison so timing does not reveal whether the user exists.
  const ok = row ? passwords.verify(password, row.password_hash) : (passwords.verify(password, passwords.hash('x')), false);
  if (!ok) {
    f.n += 1;
    if (f.n >= MAX_FAILS) { f.until = Date.now() + LOCK_MS; f.n = 0; }
    fails.set(u, f);
    throw new AppError('UNAUTHORIZED', 'auth.wrong');
  }
  fails.delete(u);
  ctx.session.teacher = { id: row.id, role: row.role, name: row.name, lastActive: Date.now() };
  events.record(ctx, 'teacher.login', null, { teacherId: row.id });
  return { name: row.name, role: row.role };
}

function logout(ctx) { ctx.session.teacher = null; return {}; }

function resetWithRecoveryKey(ctx, { username, recoveryKey, newPassword }) {
  const row = ctx.db.prepare('SELECT * FROM teachers WHERE username = ?').get(username.trim().toLowerCase());
  const key = recoveryKey.trim().toUpperCase();
  if (!row || !row.recovery_hash || !passwords.verify(key, row.recovery_hash)) throw new AppError('UNAUTHORIZED', 'auth.badRecovery');
  const newKey = newRecoveryKey();
  ctx.db.prepare('UPDATE teachers SET password_hash = ?, recovery_hash = ?, updated_at = ? WHERE id = ?').run(passwords.hash(newPassword), passwords.hash(newKey), now(), row.id);
  if (ctx.loginFails) ctx.loginFails.delete(row.username);
  events.record(ctx, 'teacher.reset', null, { teacherId: row.id });
  return { recoveryKey: newKey };
}

function changePassword(ctx, { oldPassword, newPassword }) {
  const row = ctx.db.prepare('SELECT * FROM teachers WHERE id = ?').get(ctx.session.teacher.id);
  if (!passwords.verify(oldPassword, row.password_hash)) throw new AppError('UNAUTHORIZED', 'auth.wrong');
  ctx.db.prepare('UPDATE teachers SET password_hash = ?, updated_at = ? WHERE id = ?').run(passwords.hash(newPassword), now(), row.id);
  return {};
}

/* ---------- students & sections ---------- */

/** Sections of the current year first, then earlier years (read-only history). */
function sectionsOverview(db) {
  return db.prepare(`SELECT s.id, s.name, s.class_level_id AS classLevelId, y.label AS yearLabel, y.is_current AS isCurrent,
      (SELECT COUNT(*) FROM students x WHERE x.section_id = s.id ${'AND x.status = \'active\''}) AS students
    FROM sections s JOIN class_levels c ON c.id = s.class_level_id JOIN academic_years y ON y.id = s.academic_year_id
    ORDER BY y.is_current DESC, y.label DESC, c.sort_order, s.name`).all().map((r) => ({ ...r, isCurrent: !!r.isCurrent }));
}

function createSection(ctx, { classLevelId, name }) {
  if (!ctx.db.prepare('SELECT 1 FROM class_levels WHERE id = ?').get(classLevelId)) throw new AppError('NOT_FOUND', 'error.notFound');
  const year = ctx.db.prepare('SELECT id FROM academic_years WHERE is_current = 1').get().id;
  const id = crypto.randomUUID();
  try { ctx.db.prepare('INSERT INTO sections (id, class_level_id, academic_year_id, name) VALUES (?, ?, ?, ?)').run(id, classLevelId, year, name.trim().toUpperCase()); }
  catch (e) { if (String(e.message).includes('UNIQUE')) throw new AppError('CONFLICT', 'teacher.sectionExists'); throw e; }
  return { id };
}

function listStudents(db, { sectionId, search, includeArchived }) {
  const rows = db.prepare(`SELECT id, display_name AS displayName, roll_number AS rollNumber, status, total_points AS totalPoints, (pin_hash IS NOT NULL) AS hasPin
    FROM students WHERE section_id = ? ${includeArchived ? '' : "AND status = 'active'"} ORDER BY CAST(roll_number AS INTEGER), roll_number`).all(sectionId);
  const q = (search || '').trim().toLowerCase();
  return rows.filter((r) => !q || r.displayName.toLowerCase().includes(q) || r.rollNumber.toLowerCase().includes(q)).map((r) => ({ ...r, hasPin: !!r.hasPin }));
}

function addStudent(ctx, { sectionId, displayName, rollNumber }) {
  const id = crypto.randomUUID(); const t = now();
  try { ctx.db.prepare('INSERT INTO students (id, display_name, roll_number, section_id, device_id, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)').run(id, displayName.trim(), rollNumber.trim(), sectionId, ctx.deviceId, t, t); }
  catch (e) {
    if (String(e.message).includes('UNIQUE')) throw new AppError('CONFLICT', 'teacher.rollExists');
    if (String(e.message).includes('FOREIGN')) throw new AppError('NOT_FOUND', 'error.notFound');
    throw e;
  }
  return { id };
}

function updateStudent(ctx, { id, displayName, rollNumber, status }) {
  const cur = ctx.db.prepare('SELECT * FROM students WHERE id = ?').get(id);
  if (!cur) throw new AppError('NOT_FOUND', 'error.notFound');
  try {
    ctx.db.prepare('UPDATE students SET display_name = ?, roll_number = ?, status = ?, updated_at = ? WHERE id = ?')
      .run((displayName ?? cur.display_name).trim(), (rollNumber ?? cur.roll_number).trim(), status ?? cur.status, now(), id);
  } catch (e) { if (String(e.message).includes('UNIQUE')) throw new AppError('CONFLICT', 'teacher.rollExists'); throw e; }
  return {};
}

/** Minimal CSV parser: handles quotes, commas, BOM, CRLF. */
function parseCsv(text) {
  const rows = []; let row = []; let cell = ''; let q = false;
  const src = text.replace(/^\uFEFF/, '');
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (q) { if (c === '"' && src[i + 1] === '"') { cell += '"'; i++; } else if (c === '"') q = false; else cell += c; }
    else if (c === '"') q = true;
    else if (c === ',') { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && src[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = ''; }
    else cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows.filter((r) => r.some((x) => x.trim()));
}

/** CSV columns: roll_number,name. A header row is skipped. Valid rows import; bad rows are reported with their line number. */
function importCsv(ctx, { sectionId, csvText, dryRun }) {
  if (!ctx.db.prepare('SELECT 1 FROM sections WHERE id = ?').get(sectionId)) throw new AppError('NOT_FOUND', 'error.notFound');
  const rows = parseCsv(csvText);
  const errors = []; const valid = []; const seen = new Set();
  const existing = new Set(ctx.db.prepare('SELECT roll_number FROM students WHERE section_id = ?').all(sectionId).map((r) => r.roll_number));
  rows.forEach((r, i) => {
    const line = i + 1;
    const [roll, name] = [(r[0] || '').trim(), (r[1] || '').trim()];
    if (i === 0 && /^(roll|\u0930\u094B\u0932)/i.test(roll)) return;
    if (!roll || !name) errors.push({ line, reason: 'csv.missing' });
    else if (roll.length > 12 || name.length > 40) errors.push({ line, reason: 'csv.tooLong' });
    else if (seen.has(roll) || existing.has(roll)) errors.push({ line, reason: 'csv.duplicate' });
    else { seen.add(roll); valid.push({ roll, name }); }
  });
  if (!dryRun) {
    ctx.db.transaction(() => { for (const v of valid) addStudent(ctx, { sectionId, displayName: v.name, rollNumber: v.roll }); })();
  }
  return { valid: valid.length, errors, imported: dryRun ? 0 : valid.length, preview: valid.slice(0, 5) };
}

/* ---------- results ---------- */

function sectionResults(db, sectionId) {
  const total = db.prepare("SELECT COUNT(*) c FROM modules m WHERE m.status != 'retired' AND m.class_level_id = (SELECT class_level_id FROM sections WHERE id = ?)").get(sectionId).c;
  return db.prepare(`SELECT s.id, s.display_name AS displayName, s.roll_number AS rollNumber, s.total_points AS totalPoints,
      (SELECT COUNT(*) FROM progress p WHERE p.student_id = s.id AND p.status = 'completed') AS completed,
      (SELECT MAX(last_activity_at) FROM progress p WHERE p.student_id = s.id) AS lastActivityAt,
      (SELECT ROUND(AVG(100.0 * a.score / a.max_score)) FROM attempts a WHERE a.student_id = s.id AND a.finished_at IS NOT NULL AND a.max_score > 0) AS avgPercent
    FROM students s WHERE s.section_id = ? AND (s.status = 'active' OR (SELECT is_current FROM academic_years y JOIN sections z ON z.academic_year_id = y.id WHERE z.id = s.section_id) = 0)
    ORDER BY CAST(s.roll_number AS INTEGER)`).all(sectionId).map((r) => ({ ...r, totalModules: total }));
}

function studentResults(db, studentId) {
  return db.prepare(`SELECT p.module_id AS moduleId, p.status, p.best_score AS bestScore, p.last_activity_at AS lastActivityAt,
      (SELECT COUNT(*) FROM attempts a WHERE a.student_id = p.student_id AND a.module_id = p.module_id AND a.finished_at IS NOT NULL) AS attempts
    FROM progress p WHERE p.student_id = ? ORDER BY p.last_activity_at DESC`).all(studentId);
}

/** What to reteach: most-missed questions (by first-try accuracy) and weakest modules for a section. */
function reteach(db, sectionId) {
  const questions = db.prepare(`SELECT q.id AS questionId, q.module_id AS moduleId, q.text_json AS text,
      COUNT(*) AS answers, SUM(a.is_correct) AS correct
    FROM attempt_answers a JOIN attempts t ON t.id = a.attempt_id JOIN students s ON s.id = t.student_id JOIN questions q ON q.id = a.question_id
    WHERE s.section_id = ? AND a.answered_at = (SELECT MIN(a2.answered_at) FROM attempt_answers a2 WHERE a2.attempt_id = a.attempt_id AND a2.question_id = a.question_id)
    GROUP BY q.id HAVING COUNT(*) >= 1 ORDER BY (1.0 * SUM(a.is_correct) / COUNT(*)) ASC, COUNT(*) DESC LIMIT 10`).all(sectionId)
    .map((r) => ({ questionId: r.questionId, moduleId: r.moduleId, text: JSON.parse(r.text), answers: r.answers, percentCorrect: Math.round((100 * r.correct) / r.answers) }));
  const modules = db.prepare(`SELECT t.module_id AS moduleId, COUNT(*) AS attempts, ROUND(AVG(100.0 * t.score / t.max_score)) AS avgPercent
    FROM attempts t JOIN students s ON s.id = t.student_id WHERE s.section_id = ? AND t.finished_at IS NOT NULL AND t.max_score > 0
    GROUP BY t.module_id ORDER BY avgPercent ASC`).all(sectionId);
  return { questions: questions.filter((q) => q.percentCorrect < 100), modules };
}

/* ---------- habits ---------- */

function logClassHabit(ctx, { sectionId, habitId, date, done }) {
  if (!ctx.db.prepare('SELECT 1 FROM habits WHERE id = ?').get(habitId) || !ctx.db.prepare('SELECT 1 FROM sections WHERE id = ?').get(sectionId)) throw new AppError('NOT_FOUND', 'error.notFound');
  const ex = ctx.db.prepare('SELECT id FROM habit_logs WHERE habit_id = ? AND section_id = ? AND student_id IS NULL AND log_date = ?').get(habitId, sectionId, date);
  if (ex) ctx.db.prepare('UPDATE habit_logs SET done = ?, recorded_by = ? WHERE id = ?').run(done ? 1 : 0, ctx.session.teacher.id, ex.id);
  else ctx.db.prepare('INSERT INTO habit_logs (id, habit_id, section_id, student_id, log_date, done, recorded_by, device_id) VALUES (?, ?, ?, NULL, ?, ?, ?, ?)').run(crypto.randomUUID(), habitId, sectionId, date, done ? 1 : 0, ctx.session.teacher.id, ctx.deviceId);
  events.record(ctx, 'habit.classLog', { sectionId, habitId, date, done }, { teacherId: ctx.session.teacher.id });
  return {};
}

function habitReport(db, sectionId) {
  const habits = db.prepare('SELECT id, label_json, icon FROM habits').all().map((h) => ({ id: h.id, label: JSON.parse(h.label_json) }));
  const rows = db.prepare(`SELECT habit_id AS habitId, log_date AS date, SUM(done) AS done, COUNT(*) AS total, MAX(student_id IS NULL) AS classLevel
    FROM habit_logs WHERE section_id = ? AND log_date >= date('now', '-13 day') GROUP BY habit_id, log_date ORDER BY log_date`).all(sectionId);
  return { habits, rows };
}

/* ---------- CSV export ---------- */

const csvCell = (v) => { let s = String(v ?? ''); if (/^[=+\-@]/.test(s)) s = "'" + s; return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
function resultsCsv(db, sectionId) {
  const rows = sectionResults(db, sectionId);
  const head = ['roll_number', 'name', 'missions_completed', 'missions_total', 'average_percent', 'points', 'last_activity'];
  return '\uFEFF' + [head, ...rows.map((r) => [r.rollNumber, r.displayName, r.completed, r.totalModules, r.avgPercent ?? '', r.totalPoints, r.lastActivityAt ?? ''])].map((r) => r.map(csvCell).join(',')).join('\r\n') + '\r\n';
}

module.exports = { status, setupFirst, login, logout, resetWithRecoveryKey, changePassword, createTeacher, sectionsOverview, createSection, listStudents, addStudent, updateStudent, importCsv, parseCsv, sectionResults, studentResults, reteach, logClassHabit, habitReport, resultsCsv, getSetting };
