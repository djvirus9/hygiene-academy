'use strict';
const crypto = require('node:crypto');
const { AppError } = require('../../shared/result');
const passwords = require('./passwords');
const events = require('./events');

const MAX_PIN_FAILS = 5;
const now = () => new Date().toISOString();

function getSetting(db, key, dflt) {
  const r = db.prepare('SELECT value FROM settings WHERE key = ?').get(key);
  return r ? r.value : dflt;
}
function putSetting(db, key, value) {
  db.prepare('INSERT INTO settings (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value=excluded.value, updated_at=excluded.updated_at').run(key, String(value), now());
}

function listClasses(db) {
  return db.prepare('SELECT id, sort_order AS sortOrder, age_band AS band FROM class_levels ORDER BY sort_order').all();
}

function currentYearId(db) {
  const r = db.prepare('SELECT id FROM academic_years WHERE is_current = 1').get();
  return r && r.id;
}

function listSections(db, classLevelId) {
  return db.prepare('SELECT id, name FROM sections WHERE class_level_id = ? AND academic_year_id = ? ORDER BY name').all(classLevelId, currentYearId(db));
}

function listStudents(db, sectionId) {
  return db.prepare("SELECT id, roll_number AS rollNumber, display_name AS displayName FROM students WHERE section_id = ? AND status = 'active' ORDER BY CAST(roll_number AS INTEGER), roll_number").all(sectionId);
}

function profile(db, studentId) {
  const s = db.prepare(`SELECT s.id, s.display_name AS displayName, s.roll_number AS rollNumber, s.section_id AS sectionId, s.avatar_id AS avatarId,
      s.total_points AS totalPoints, sec.class_level_id AS classLevelId, cl.age_band AS band, (s.pin_hash IS NOT NULL) AS hasPin
    FROM students s JOIN sections sec ON sec.id = s.section_id JOIN class_levels cl ON cl.id = sec.class_level_id WHERE s.id = ?`).get(studentId);
  if (!s) throw new AppError('NOT_FOUND', 'error.notFound');
  s.hasPin = !!s.hasPin;
  s.prefs = {};
  for (const r of db.prepare("SELECT key, value FROM settings WHERE key LIKE ?").all(`pref:${studentId}:%`)) s.prefs[r.key.split(':')[2]] = r.value;
  return s;
}

/** Choose a student by section + roll. Starts the session unless a PIN is needed. */
function enter(ctx, { sectionId, rollNumber }) {
  const row = ctx.db.prepare("SELECT id, pin_hash FROM students WHERE section_id = ? AND roll_number = ? AND status = 'active'").get(sectionId, rollNumber);
  if (!row) throw new AppError('NOT_FOUND', 'student.notFound');
  if (row.pin_hash) {
    if (Number(getSetting(ctx.db, `pinfail:${row.id}`, '0')) >= MAX_PIN_FAILS) throw new AppError('FORBIDDEN', 'pin.locked');
    ctx.session.studentId = null;
    return { pinRequired: true, studentId: row.id };
  }
  ctx.session.studentId = row.id;
  events.record(ctx, 'student.login', null, { studentId: row.id });
  return { pinRequired: false, profile: profile(ctx.db, row.id) };
}

function verifyPin(ctx, { studentId, pin }) {
  const row = ctx.db.prepare("SELECT pin_hash FROM students WHERE id = ? AND status = 'active'").get(studentId);
  if (!row || !row.pin_hash) throw new AppError('NOT_FOUND', 'error.notFound');
  const key = `pinfail:${studentId}`;
  const fails = Number(getSetting(ctx.db, key, '0'));
  if (fails >= MAX_PIN_FAILS) throw new AppError('FORBIDDEN', 'pin.locked');
  if (!passwords.verify(pin, row.pin_hash)) {
    putSetting(ctx.db, key, fails + 1);
    const left = MAX_PIN_FAILS - fails - 1;
    throw new AppError(left > 0 ? 'UNAUTHORIZED' : 'FORBIDDEN', left > 0 ? 'pin.wrong' : 'pin.locked', { remaining: left });
  }
  putSetting(ctx.db, key, 0);
  ctx.session.studentId = studentId;
  events.record(ctx, 'student.login', null, { studentId });
  return { profile: profile(ctx.db, studentId) };
}

/** The student sets or changes their own picture PIN (Class 4 and up). */
function setPin(ctx, { pin }) {
  const p = profile(ctx.db, requireStudent(ctx));
  if (p.band === 'A' || ['class-3'].includes(p.classLevelId)) throw new AppError('FORBIDDEN', 'pin.notForClass');
  ctx.db.prepare('UPDATE students SET pin_hash = ?, updated_at = ? WHERE id = ?').run(passwords.hash(pin), now(), p.id);
  putSetting(ctx.db, `pinfail:${p.id}`, 0);
  return { hasPin: true };
}

/** Teacher-side reset: clears PIN and lockout. */
function resetPin(db, studentId) {
  db.prepare('UPDATE students SET pin_hash = NULL, updated_at = ? WHERE id = ?').run(now(), studentId);
  putSetting(db, `pinfail:${studentId}`, 0);
}

function selfRegister(ctx, { sectionId, displayName }) {
  if (getSetting(ctx.db, 'allow_self_registration', 'off') !== 'on') throw new AppError('FORBIDDEN', 'student.registrationOff');
  const sec = ctx.db.prepare('SELECT id FROM sections WHERE id = ?').get(sectionId);
  if (!sec) throw new AppError('NOT_FOUND', 'error.notFound');
  const max = ctx.db.prepare("SELECT MAX(CAST(roll_number AS INTEGER)) m FROM students WHERE section_id = ?").get(sectionId).m || 0;
  const id = crypto.randomUUID();
  const t = now();
  ctx.db.prepare('INSERT INTO students (id, display_name, roll_number, section_id, device_id, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .run(id, displayName.trim(), String(max + 1), sectionId, ctx.deviceId, t, t);
  ctx.session.studentId = id;
  events.record(ctx, 'student.register', null, { studentId: id });
  return { profile: profile(ctx.db, id) };
}

function requireStudent(ctx) {
  if (!ctx.session.studentId) throw new AppError('UNAUTHORIZED', 'error.unauthorized');
  return ctx.session.studentId;
}

function updatePreferences(ctx, prefs) {
  const id = requireStudent(ctx);
  for (const [k, v] of Object.entries(prefs)) putSetting(ctx.db, `pref:${id}:${k}`, v);
  return profile(ctx.db, id).prefs;
}

function leave(ctx) {
  if (ctx.session.studentId) events.record(ctx, 'student.logout', null, { studentId: ctx.session.studentId });
  ctx.session.studentId = null;
}

module.exports = { listClasses, listSections, listStudents, profile, enter, verifyPin, setPin, resetPin, selfRegister, requireStudent, updatePreferences, leave, getSetting, putSetting, MAX_PIN_FAILS };
