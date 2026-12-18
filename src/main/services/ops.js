'use strict';
const crypto = require('node:crypto');
const zlib = require('node:zlib');
const { AppError } = require('../../shared/result');
const students = require('./students');

const now = () => new Date().toISOString();

/* ================= results pack (student PC -> teacher PC) ================= */

const TABLES = ['academic_years', 'sections', 'students', 'attempts', 'attempt_answers', 'progress', 'student_badges', 'garden_items', 'habit_logs', 'activity_events'];

function exportResults(ctx) {
  const all = (sql) => ctx.db.prepare(sql).all();
  const data = {
    format: 'ha-results', version: 1, deviceId: ctx.deviceId, createdAt: now(),
    schema: ctx.db.prepare('SELECT id FROM schema_migrations ORDER BY id DESC LIMIT 1').get().id,
    academic_years: all('SELECT * FROM academic_years'), sections: all('SELECT * FROM sections'),
    students: all('SELECT id, display_name, roll_number, section_id, avatar_id, preferred_locale, total_points, status, device_id, created_at, updated_at FROM students'), // no PIN hashes
    attempts: all('SELECT * FROM attempts'), attempt_answers: all('SELECT * FROM attempt_answers'), progress: all('SELECT * FROM progress'),
    student_badges: all('SELECT * FROM student_badges'), garden_items: all('SELECT * FROM garden_items'),
    habit_logs: all('SELECT * FROM habit_logs'), activity_events: all('SELECT * FROM activity_events'),
  };
  return zlib.gzipSync(Buffer.from(JSON.stringify(data)));
}

class Rollback extends Error {}

/**
 * Merge a results pack. Append-only rows are matched by UUID and never duplicated; student profile fields use the
 * newer updated_at; nothing is ever deleted. dryRun reports the counts and rolls everything back.
 */
function importResults(ctx, buf, { dryRun = false } = {}) {
  let data;
  try { data = JSON.parse(zlib.gunzipSync(buf).toString('utf8')); } catch (_) { throw new AppError('CONTENT_INVALID', 'results.notPack'); }
  if (!data || data.format !== 'ha-results' || data.version !== 1 || TABLES.some((t) => !Array.isArray(data[t]))) throw new AppError('CONTENT_INVALID', 'results.notPack');
  const db = ctx.db;
  const added = Object.fromEntries(TABLES.map((t) => [t, 0]));
  const skipped = { students: [], attempts: 0, answers: 0, other: 0 };
  const run = (sql, ...p) => db.prepare(sql).run(...p).changes;

  const apply = () => {
    for (const y of data.academic_years) added.academic_years += run('INSERT OR IGNORE INTO academic_years (id, label, is_current) VALUES (?, ?, 0)', y.id, y.label);
    const secMap = new Map();
    for (const s of data.sections) {
      if (!db.prepare('SELECT 1 FROM class_levels WHERE id = ?').get(s.class_level_id) || !db.prepare('SELECT 1 FROM academic_years WHERE id = ?').get(s.academic_year_id)) { skipped.other++; continue; }
      const same = db.prepare('SELECT id FROM sections WHERE id = ?').get(s.id);
      const byName = db.prepare('SELECT id FROM sections WHERE class_level_id = ? AND academic_year_id = ? AND name = ?').get(s.class_level_id, s.academic_year_id, s.name);
      if (same || byName) secMap.set(s.id, (same || byName).id);
      else { run('INSERT INTO sections (id, class_level_id, academic_year_id, name) VALUES (?, ?, ?, ?)', s.id, s.class_level_id, s.academic_year_id, s.name); secMap.set(s.id, s.id); added.sections++; }
    }
    const skipStudent = new Set();
    for (const s of data.students) {
      const sec = secMap.get(s.section_id);
      if (!sec) { skipStudent.add(s.id); skipped.students.push({ id: s.id, reason: 'no-section' }); continue; }
      const ex = db.prepare('SELECT * FROM students WHERE id = ?').get(s.id);
      if (ex) {
        if (s.updated_at > ex.updated_at) {
          const clash = db.prepare('SELECT 1 FROM students WHERE section_id = ? AND roll_number = ? AND id != ?').get(ex.section_id, s.roll_number, s.id);
          run('UPDATE students SET display_name = ?, roll_number = ?, avatar_id = ?, preferred_locale = ?, status = ?, updated_at = ? WHERE id = ?',
            s.display_name, clash ? ex.roll_number : s.roll_number, s.avatar_id, s.preferred_locale, s.status, s.updated_at, s.id);
        }
        run('UPDATE students SET total_points = MAX(total_points, ?) WHERE id = ?', s.total_points, s.id);
        continue;
      }
      const clash = db.prepare('SELECT 1 FROM students WHERE section_id = ? AND roll_number = ?').get(sec, s.roll_number);
      if (clash) { skipStudent.add(s.id); skipped.students.push({ id: s.id, reason: 'roll-conflict', roll: s.roll_number }); continue; }
      run('INSERT INTO students (id, display_name, roll_number, section_id, avatar_id, preferred_locale, total_points, status, device_id, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
        s.id, s.display_name, s.roll_number, sec, s.avatar_id, s.preferred_locale, s.total_points, s.status, s.device_id, s.created_at, s.updated_at);
      added.students++;
    }
    const haveModule = (id) => !!db.prepare('SELECT 1 FROM modules WHERE id = ?').get(id);
    const okStudent = (id) => !skipStudent.has(id) && !!db.prepare('SELECT 1 FROM students WHERE id = ?').get(id);
    const attemptOk = new Set();
    for (const a of data.attempts) {
      if (!okStudent(a.student_id) || !haveModule(a.module_id)) { skipped.attempts++; continue; }
      added.attempts += run('INSERT OR IGNORE INTO attempts (id, student_id, module_id, kind, started_at, finished_at, score, max_score, device_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
        a.id, a.student_id, a.module_id, a.kind, a.started_at, a.finished_at, a.score, a.max_score, a.device_id);
      attemptOk.add(a.id);
    }
    for (const a of data.attempt_answers) {
      if (!attemptOk.has(a.attempt_id) && !db.prepare('SELECT 1 FROM attempts WHERE id = ?').get(a.attempt_id)) { skipped.answers++; continue; }
      if (!db.prepare('SELECT 1 FROM questions WHERE id = ?').get(a.question_id)) { skipped.answers++; continue; }
      added.attempt_answers += run('INSERT OR IGNORE INTO attempt_answers (id, attempt_id, question_id, response_json, is_correct, time_ms, answered_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
        a.id, a.attempt_id, a.question_id, a.response_json, a.is_correct, a.time_ms, a.answered_at);
    }
    for (const p of data.progress) {
      if (!okStudent(p.student_id) || !haveModule(p.module_id)) { skipped.other++; continue; }
      const ex = db.prepare('SELECT * FROM progress WHERE student_id = ? AND module_id = ?').get(p.student_id, p.module_id);
      if (!ex) { run('INSERT INTO progress (student_id, module_id, status, best_score, last_activity_at, completed_at) VALUES (?, ?, ?, ?, ?, ?)', p.student_id, p.module_id, p.status, p.best_score, p.last_activity_at, p.completed_at); added.progress++; continue; }
      const rank = { not_started: 0, in_progress: 1, completed: 2 };
      run('UPDATE progress SET status = ?, best_score = MAX(best_score, ?), last_activity_at = MAX(COALESCE(last_activity_at, ?), ?), completed_at = COALESCE(completed_at, ?) WHERE student_id = ? AND module_id = ?',
        rank[p.status] > rank[ex.status] ? p.status : ex.status, p.best_score, p.last_activity_at, p.last_activity_at, p.completed_at, p.student_id, p.module_id);
    }
    for (const b of data.student_badges) {
      if (!okStudent(b.student_id) || !db.prepare('SELECT 1 FROM badges WHERE id = ?').get(b.badge_id)) { skipped.other++; continue; }
      added.student_badges += run('INSERT OR IGNORE INTO student_badges (student_id, badge_id, awarded_at) VALUES (?, ?, ?)', b.student_id, b.badge_id, b.awarded_at);
    }
    for (const g of data.garden_items) {
      if (!okStudent(g.student_id)) { skipped.other++; continue; }
      const ex = db.prepare('SELECT stage FROM garden_items WHERE student_id = ? AND item_id = ?').get(g.student_id, g.item_id);
      if (!ex) { run('INSERT INTO garden_items (student_id, item_id, stage, updated_at) VALUES (?, ?, ?, ?)', g.student_id, g.item_id, g.stage, g.updated_at); added.garden_items++; }
      else run('UPDATE garden_items SET stage = MAX(stage, ?) WHERE student_id = ? AND item_id = ?', g.stage, g.student_id, g.item_id); // never shrinks
    }
    for (const h of data.habit_logs) {
      const sec = secMap.get(h.section_id);
      if (!sec || !db.prepare('SELECT 1 FROM habits WHERE id = ?').get(h.habit_id) || (h.student_id && !okStudent(h.student_id))) { skipped.other++; continue; }
      const teacher = h.recorded_by && db.prepare('SELECT 1 FROM teachers WHERE id = ?').get(h.recorded_by) ? h.recorded_by : null;
      added.habit_logs += run('INSERT OR IGNORE INTO habit_logs (id, habit_id, section_id, student_id, log_date, done, recorded_by, device_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?)', h.id, h.habit_id, sec, h.student_id, h.log_date, h.done, teacher, h.device_id);
    }
    for (const e of data.activity_events) {
      added.activity_events += run('INSERT OR IGNORE INTO activity_events (id, student_id, teacher_id, type, payload_json, occurred_at, device_id) VALUES (?, ?, NULL, ?, ?, ?, ?)', e.id, e.student_id, e.type, e.payload_json, e.occurred_at, e.device_id);
    }
  };
  try {
    db.transaction(() => { apply(); if (dryRun) throw new Rollback(); })();
  } catch (e) { if (!(e instanceof Rollback)) throw e; }
  return { added, skipped, dryRun, fromDevice: data.deviceId };
}

/* ================= academic year rollover ================= */

const NEXT = { kindergarten: 'class-1', 'class-1': 'class-2', 'class-2': 'class-3', 'class-3': 'class-4', 'class-4': 'class-5', 'class-5': 'class-6', 'class-6': 'class-7', 'class-7': 'class-8', 'class-8': null, advanced: 'advanced' };

/**
 * Start a new academic year. Each active student gets a NEW record in the promoted section (clean progress and points);
 * the old record is archived in its old section, so last year's results stay viewable. Class 8 students leave.
 */
function rollover(ctx, { label, dryRun = false }) {
  if (ctx.db.prepare('SELECT 1 FROM academic_years WHERE label = ?').get(label)) throw new AppError('CONFLICT', 'rollover.labelExists');
  const cur = ctx.db.prepare('SELECT id FROM academic_years WHERE is_current = 1').get();
  const sections = ctx.db.prepare('SELECT * FROM sections WHERE academic_year_id = ?').all(cur.id);
  const out = { promoted: 0, left: 0, sections: 0 };
  const apply = () => {
    const yearId = crypto.randomUUID();
    ctx.db.prepare('UPDATE academic_years SET is_current = 0').run();
    ctx.db.prepare('INSERT INTO academic_years (id, label, is_current) VALUES (?, ?, 1)').run(yearId, label);
    for (const sec of sections) {
      const next = NEXT[sec.class_level_id];
      const studs = ctx.db.prepare("SELECT * FROM students WHERE section_id = ? AND status = 'active'").all(sec.id);
      let newSec = null;
      if (next) {
        newSec = crypto.randomUUID();
        ctx.db.prepare('INSERT INTO sections (id, class_level_id, academic_year_id, name) VALUES (?, ?, ?, ?)').run(newSec, next, yearId, sec.name);
        out.sections++;
      }
      for (const s of studs) {
        ctx.db.prepare("UPDATE students SET status = 'archived', updated_at = ? WHERE id = ?").run(now(), s.id);
        if (newSec) {
          const t = now();
          ctx.db.prepare('INSERT INTO students (id, display_name, roll_number, section_id, avatar_id, preferred_locale, device_id, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
            .run(crypto.randomUUID(), s.display_name, s.roll_number, newSec, s.avatar_id, s.preferred_locale, ctx.deviceId, t, t);
          out.promoted++;
        } else out.left++;
      }
    }
  };
  try { ctx.db.transaction(() => { apply(); if (dryRun) throw new Rollback(); })(); } catch (e) { if (!(e instanceof Rollback)) throw e; }
  return { ...out, dryRun };
}

/* ================= pre/post assessment ================= */

function setAssessment(ctx, { moduleId, on }) {
  if (!ctx.db.prepare('SELECT 1 FROM modules WHERE id = ?').get(moduleId)) throw new AppError('NOT_FOUND', 'error.notFound');
  students.putSetting(ctx.db, `assess:${moduleId}`, on ? 'on' : 'off');
  return {};
}

/** Learning gain: average of each student's pre-check vs their first scored quiz attempt, for students who have both. */
function assessmentReport(db, sectionId) {
  const rows = db.prepare(`
    SELECT p.module_id AS moduleId, p.student_id AS studentId,
      100.0 * p.score / p.max_score AS pre,
      (SELECT 100.0 * q.score / q.max_score FROM attempts q WHERE q.student_id = p.student_id AND q.module_id = p.module_id AND q.kind = 'quiz' AND q.finished_at IS NOT NULL AND q.max_score > 0 ORDER BY q.started_at LIMIT 1) AS post
    FROM attempts p JOIN students s ON s.id = p.student_id
    WHERE s.section_id = ? AND p.kind = 'pre' AND p.finished_at IS NOT NULL AND p.max_score > 0
      AND p.started_at = (SELECT MIN(p2.started_at) FROM attempts p2 WHERE p2.student_id = p.student_id AND p2.module_id = p.module_id AND p2.kind = 'pre' AND p2.finished_at IS NOT NULL)`).all(sectionId);
  const by = new Map();
  for (const r of rows) { if (r.post == null) continue; const a = by.get(r.moduleId) || []; a.push(r); by.set(r.moduleId, a); }
  const avg = (a, k) => Math.round(a.reduce((s, r) => s + r[k], 0) / a.length);
  return [...by.entries()].map(([moduleId, a]) => ({ moduleId, n: a.length, avgPre: avg(a, 'pre'), avgPost: avg(a, 'post'), change: avg(a, 'post') - avg(a, 'pre') }));
}

/* ================= device settings (admin) ================= */

const DEVICE_SETTINGS = {
  kiosk_mode: (v) => ['on', 'off'].includes(v),
  low_resource: (v) => ['on', 'off'].includes(v),
  allow_self_registration: (v) => ['on', 'off'].includes(v),
  narration_default: (v) => ['on', 'off'].includes(v),
  inactivity_timeout_sec: (v) => /^\d+$/.test(v) && +v >= 30 && +v <= 1800,
  school_name: (v) => v.length <= 60,
};

function setDeviceSetting(ctx, { key, value }) {
  if (!DEVICE_SETTINGS[key]) throw new AppError('FORBIDDEN', 'error.forbidden');
  if (!DEVICE_SETTINGS[key](value)) throw new AppError('VALIDATION', 'error.validation');
  students.putSetting(ctx.db, key, value);
  if (key === 'kiosk_mode' && ctx.applyKiosk) ctx.applyKiosk(value === 'on');
  return { key, value };
}

module.exports = { exportResults, importResults, rollover, NEXT, setAssessment, assessmentReport, setDeviceSetting, DEVICE_SETTINGS };
