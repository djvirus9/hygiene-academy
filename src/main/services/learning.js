'use strict';
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { AppError } = require('../../shared/result');
const events = require('./events');
const { requireStudent } = require('./students');
const { mediaUrl } = require('./content');

const now = () => new Date().toISOString();
const MAX_TRIES = 2;
const shuffle = (a) => { const r = a.slice(); for (let i = r.length - 1; i > 0; i--) { const j = crypto.randomInt(i + 1); [r[i], r[j]] = [r[j], r[i]]; } return r; };

/** Students see published modules. Draft *pack* content is shown only in dev/showDrafts. Teacher drafts never. */
function isVisible(ctx, m) {
  return m.status === 'published' || (m.status === 'draft' && m.source === 'pack' && !!ctx.showDrafts);
}

function moduleRow(ctx, moduleId) {
  const m = ctx.db.prepare('SELECT * FROM modules WHERE id = ?').get(moduleId);
  if (!m || !isVisible(ctx, m)) throw new AppError('NOT_FOUND', 'error.notFound');
  return m;
}

function passPercent(ctx, mod) {
  for (const root of ctx.contentRoots.slice().reverse()) {
    const f = path.join(root, mod.path, 'quiz.json');
    if (fs.existsSync(f)) { try { return JSON.parse(fs.readFileSync(f, 'utf8')).passPercent || 60; } catch (_) { /* fall through */ } }
  }
  return 60;
}

/** Questions for the student UI: never includes which option is correct. */
function loadQuestions(ctx, moduleId) {
  const qs = ctx.db.prepare("SELECT * FROM questions WHERE module_id = ? AND status = 'published' ORDER BY position").all(moduleId);
  const opts = ctx.db.prepare('SELECT * FROM question_options WHERE question_id = ? ORDER BY position');
  const mod = ctx.db.prepare('SELECT path FROM modules WHERE id = ?').get(moduleId);
  return qs.map((q) => {
    const media = q.media_json ? JSON.parse(q.media_json) : {};
    const u = (m) => (m && m.hi ? { hi: mediaUrl(media.abs ? m.hi : `${mod.path}/${m.hi}`) } : null);
    const image = media.image ? mediaUrl(media.abs ? media.image : `${mod.path}/${media.image}`) : null;
    const options = opts.all(q.id).map((o) => { const t = JSON.parse(o.text_json); const id = t.id; delete t.id; return { id, text: t }; });
    return {
      id: q.id, type: q.type, points: q.points, difficulty: q.difficulty,
      text: JSON.parse(q.text_json), audio: u(media.audio), image,
      options: q.type === 'sequence' || q.type === 'multi' || q.type === 'single' ? shuffle(options) : options,
    };
  });
}

const assessmentOn = (ctx, moduleId) => (ctx.db.prepare('SELECT value FROM settings WHERE key = ?').get(`assess:${moduleId}`) || {}).value === 'on';
const preDone = (ctx, studentId, moduleId) => !!ctx.db.prepare("SELECT 1 FROM attempts WHERE student_id = ? AND module_id = ? AND kind = 'pre' AND finished_at IS NOT NULL").get(studentId, moduleId);
const hasQuizAttempt = (ctx, studentId, moduleId) => !!ctx.db.prepare("SELECT 1 FROM attempts WHERE student_id = ? AND module_id = ? AND kind = 'quiz' AND finished_at IS NOT NULL").get(studentId, moduleId);
/** The pre-check is offered once, before the student's first scored attempt. */
function preAvailable(ctx, studentId, moduleId) { return assessmentOn(ctx, moduleId) && !preDone(ctx, studentId, moduleId) && !hasQuizAttempt(ctx, studentId, moduleId); }
function assessmentStatus(ctx, { moduleId }) {
  const studentId = requireStudent(ctx); moduleRow(ctx, moduleId);
  return { enabled: assessmentOn(ctx, moduleId), preAvailable: preAvailable(ctx, studentId, moduleId) };
}

function startAttempt(ctx, { moduleId, kind }) {
  const studentId = requireStudent(ctx);
  const mod = moduleRow(ctx, moduleId);
  const questions = loadQuestions(ctx, moduleId);
  if (!questions.length) throw new AppError('NOT_FOUND', 'error.notFound');
  if (kind === 'pre' && !preAvailable(ctx, studentId, moduleId)) throw new AppError('CONFLICT', 'assess.notAvailable');
  const id = crypto.randomUUID();
  const max = questions.reduce((s, q) => s + q.points, 0);
  ctx.db.prepare('INSERT INTO attempts (id, student_id, module_id, kind, started_at, max_score, device_id) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .run(id, studentId, mod.id, kind || 'quiz', now(), max, ctx.deviceId);
  if (kind !== 'pre') ctx.db.prepare(`INSERT INTO progress (student_id, module_id, status, last_activity_at) VALUES (?, ?, 'in_progress', ?)
    ON CONFLICT(student_id, module_id) DO UPDATE SET last_activity_at = excluded.last_activity_at,
      status = CASE WHEN progress.status = 'completed' THEN 'completed' ELSE 'in_progress' END`).run(studentId, mod.id, now());
  events.record(ctx, 'attempt.start', { attemptId: id, moduleId }, { studentId });
  return { attemptId: id, questions, maxScore: max };
}

function evaluate(q, opts, response) {
  const correctIds = opts.filter((o) => o.is_correct).map((o) => o.id);
  if (q.type === 'sequence') {
    const want = opts.slice().sort((a, b) => a.order_index - b.order_index).map((o) => o.id);
    const got = response.order || [];
    return { isCorrect: want.length === got.length && want.every((v, i) => v === got[i]), correct: { order: want } };
  }
  const got = (response.optionIds || []).slice().sort();
  const want = correctIds.slice().sort();
  return { isCorrect: got.length === want.length && want.every((v, i) => v === got[i]), correct: { optionIds: correctIds } };
}

function submitAnswer(ctx, { attemptId, questionId, response, timeMs }) {
  const studentId = requireStudent(ctx);
  const at = ctx.db.prepare('SELECT * FROM attempts WHERE id = ? AND student_id = ?').get(attemptId, studentId);
  if (!at) throw new AppError('NOT_FOUND', 'error.notFound');
  if (at.finished_at) throw new AppError('CONFLICT', 'quiz.finished');
  const q = ctx.db.prepare("SELECT * FROM questions WHERE id = ? AND module_id = ? AND status = 'published'").get(questionId, at.module_id);
  if (!q) throw new AppError('NOT_FOUND', 'error.notFound');
  const opts = ctx.db.prepare('SELECT id, is_correct, order_index FROM question_options WHERE question_id = ?').all(questionId)
    .map((o) => ({ ...o, id: o.id.slice(questionId.length + 1) }));
  const valid = new Set(opts.map((o) => o.id));
  const given = q.type === 'sequence' ? response.order : response.optionIds;
  if (!Array.isArray(given) || !given.length || given.some((x) => !valid.has(x)) || new Set(given).size !== given.length) throw new AppError('VALIDATION', 'error.validation');
  if (q.type === 'sequence' && given.length !== opts.length) throw new AppError('VALIDATION', 'error.validation');
  if (q.type !== 'multi' && q.type !== 'sequence' && given.length !== 1) throw new AppError('VALIDATION', 'error.validation');

  const prior = ctx.db.prepare('SELECT is_correct FROM attempt_answers WHERE attempt_id = ? AND question_id = ? ORDER BY answered_at').all(attemptId, questionId);
  if (prior.some((p) => p.is_correct) || prior.length >= MAX_TRIES) throw new AppError('CONFLICT', 'quiz.locked');

  const { isCorrect, correct } = evaluate(q, opts, response);
  ctx.db.prepare('INSERT INTO attempt_answers (id, attempt_id, question_id, response_json, is_correct, time_ms, answered_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .run(crypto.randomUUID(), attemptId, questionId, JSON.stringify(response), isCorrect ? 1 : 0, timeMs ?? null, now());
  const tries = prior.length + 1;
  const points = isCorrect ? (tries === 1 ? q.points : Math.ceil(q.points / 2)) : 0;
  const exhausted = !isCorrect && tries >= MAX_TRIES;
  const mod = ctx.db.prepare('SELECT path FROM modules WHERE id = ?').get(at.module_id);
  const media = q.media_json ? JSON.parse(q.media_json) : {};
  events.record(ctx, 'answer.submit', { attemptId, questionId, isCorrect, tries }, { studentId });
  return {
    isCorrect, points, tries, canRetry: !isCorrect && !exhausted,
    correct: isCorrect || exhausted ? correct : undefined,
    explanation: isCorrect || exhausted ? (q.explanation_json ? JSON.parse(q.explanation_json) : null) : null,
    explanationAudio: (isCorrect || exhausted) && media.audioExplanation && media.audioExplanation.hi ? { hi: mediaUrl(`${mod.path}/${media.audioExplanation.hi}`) } : null,
  };
}

const POINTS_SQL = `
  SELECT q.id AS question_id, q.points,
    (SELECT COUNT(*) FROM attempt_answers a WHERE a.attempt_id = ? AND a.question_id = q.id) AS tries,
    (SELECT MAX(is_correct) FROM attempt_answers a WHERE a.attempt_id = ? AND a.question_id = q.id) AS got
  FROM questions q WHERE q.module_id = ? AND q.status = 'published'`;

function finishAttempt(ctx, { attemptId }) {
  const studentId = requireStudent(ctx);
  const at = ctx.db.prepare('SELECT * FROM attempts WHERE id = ? AND student_id = ?').get(attemptId, studentId);
  if (!at) throw new AppError('NOT_FOUND', 'error.notFound');
  const mod = ctx.db.prepare('SELECT * FROM modules WHERE id = ?').get(at.module_id);
  if (at.finished_at) return resultFor(ctx, at, mod, { newBadges: [], garden: null, pointsEarned: 0 });
  if (at.kind === 'pre') { // pre-check: recorded for the teacher's learning-gain report, no points, badges or progress
    let sc = 0;
    for (const r of ctx.db.prepare(POINTS_SQL).all(attemptId, attemptId, at.module_id)) if (r.got) sc += r.tries === 1 ? r.points : Math.ceil(r.points / 2);
    ctx.db.prepare('UPDATE attempts SET score = ?, finished_at = ? WHERE id = ?').run(sc, now(), attemptId);
    events.record(ctx, 'attempt.finish', { attemptId, moduleId: mod.id, score: sc, max: at.max_score, pre: true }, { studentId });
    return { ...resultFor(ctx, { ...at, score: sc }, mod, { newBadges: [], garden: null, pointsEarned: 0 }), pre: true };
  }

  let score = 0;
  for (const r of ctx.db.prepare(POINTS_SQL).all(attemptId, attemptId, at.module_id)) {
    if (r.got) score += r.tries === 1 ? r.points : Math.ceil(r.points / 2);
  }
  const t = now();
  const tx = ctx.db.transaction(() => {
    ctx.db.prepare('UPDATE attempts SET score = ?, finished_at = ? WHERE id = ?').run(score, t, attemptId);
    const prog = ctx.db.prepare('SELECT status, best_score FROM progress WHERE student_id = ? AND module_id = ?').get(studentId, mod.id);
    const prevBest = prog ? prog.best_score : 0;
    const passed = at.max_score > 0 && (score / at.max_score) * 100 >= passPercent(ctx, mod);
    const wasDone = prog && prog.status === 'completed';
    const status = wasDone || passed ? 'completed' : 'in_progress';
    ctx.db.prepare(`INSERT INTO progress (student_id, module_id, status, best_score, last_activity_at, completed_at) VALUES (?, ?, ?, ?, ?, ?)
      ON CONFLICT(student_id, module_id) DO UPDATE SET status = excluded.status, best_score = MAX(progress.best_score, excluded.best_score),
        last_activity_at = excluded.last_activity_at, completed_at = COALESCE(progress.completed_at, excluded.completed_at)`)
      .run(studentId, mod.id, status, score, t, status === 'completed' ? t : null);
    const earned = Math.max(0, score - prevBest);
    if (earned) ctx.db.prepare('UPDATE students SET total_points = total_points + ?, updated_at = ? WHERE id = ?').run(earned, t, studentId);
    const garden = passed && !wasDone ? growGarden(ctx, studentId, mod.family) : null;
    const newBadges = awardBadges(ctx, studentId);
    events.record(ctx, 'attempt.finish', { attemptId, moduleId: mod.id, score, max: at.max_score, passed }, { studentId });
    return { pointsEarned: earned, garden, newBadges };
  });
  return resultFor(ctx, { ...at, score, finished_at: t }, mod, tx());
}

function resultFor(ctx, at, mod, extra) {
  const percent = at.max_score ? Math.round((at.score / at.max_score) * 100) : 0;
  return { attemptId: at.id, score: at.score, maxScore: at.max_score, percent, passed: percent >= passPercent(ctx, mod), ...extra };
}

/** Garden items only ever grow: stage = max(existing, new). */
function growGarden(ctx, studentId, itemId) {
  const t = now();
  const cur = ctx.db.prepare('SELECT stage FROM garden_items WHERE student_id = ? AND item_id = ?').get(studentId, itemId);
  const stage = Math.min(5, (cur ? cur.stage : 0) + 1);
  ctx.db.prepare(`INSERT INTO garden_items (student_id, item_id, stage, updated_at) VALUES (?, ?, ?, ?)
    ON CONFLICT(student_id, item_id) DO UPDATE SET stage = MAX(garden_items.stage, excluded.stage), updated_at = excluded.updated_at`).run(studentId, itemId, stage, t);
  return { itemId, stage };
}

/** Rule engine over badges.rule_json. INSERT OR IGNORE makes awarding idempotent. */
function awardBadges(ctx, studentId) {
  const done = ctx.db.prepare("SELECT m.family, COUNT(*) c FROM progress p JOIN modules m ON m.id = p.module_id WHERE p.student_id = ? AND p.status = 'completed' GROUP BY m.family").all(studentId);
  const total = done.reduce((s, r) => s + r.c, 0);
  const perfect = ctx.db.prepare('SELECT COUNT(DISTINCT module_id) c FROM attempts WHERE student_id = ? AND finished_at IS NOT NULL AND max_score > 0 AND score = max_score').get(studentId).c;
  const out = [];
  const ins = ctx.db.prepare('INSERT OR IGNORE INTO student_badges (student_id, badge_id, awarded_at) VALUES (?, ?, ?)');
  for (const b of ctx.db.prepare('SELECT * FROM badges').all()) {
    const rule = JSON.parse(b.rule_json);
    let met = false;
    if (rule.type === 'modules_completed') met = total >= rule.count;
    else if (rule.type === 'perfect_quiz') met = perfect >= rule.count;
    else if (rule.type === 'family_completed') met = ((done.find((d) => d.family === rule.family) || {}).c || 0) >= rule.count;
    if (met && ins.run(studentId, b.id, now()).changes === 1) {
      out.push({ id: b.id, name: JSON.parse(b.name_json), description: JSON.parse(b.description_json), icon: b.icon });
      events.record(ctx, 'badge.award', { badgeId: b.id }, { studentId });
    }
  }
  return out;
}

function getProgress(ctx) {
  const studentId = requireStudent(ctx);
  return ctx.db.prepare('SELECT module_id AS moduleId, status, best_score AS bestScore, last_activity_at AS lastActivityAt FROM progress WHERE student_id = ?').all(studentId);
}

function getBadges(ctx) {
  const studentId = requireStudent(ctx);
  return ctx.db.prepare(`SELECT b.id, b.name_json, b.description_json, b.icon, sb.awarded_at FROM badges b
    LEFT JOIN student_badges sb ON sb.badge_id = b.id AND sb.student_id = ? ORDER BY b.rowid`).all(studentId)
    .map((r) => ({ id: r.id, name: JSON.parse(r.name_json), description: JSON.parse(r.description_json), icon: r.icon, awardedAt: r.awarded_at }));
}

function getGarden(ctx) {
  const studentId = requireStudent(ctx);
  return ctx.db.prepare('SELECT item_id AS itemId, stage FROM garden_items WHERE student_id = ?').all(studentId);
}

function listHabits(ctx) {
  requireStudent(ctx);
  return ctx.db.prepare('SELECT id, label_json, icon FROM habits').all().map((h) => ({ id: h.id, label: JSON.parse(h.label_json), icon: h.icon }));
}

function logHabit(ctx, { habitId, done }) {
  const studentId = requireStudent(ctx);
  const h = ctx.db.prepare('SELECT id FROM habits WHERE id = ?').get(habitId);
  if (!h) throw new AppError('NOT_FOUND', 'error.notFound');
  const sec = ctx.db.prepare('SELECT section_id FROM students WHERE id = ?').get(studentId).section_id;
  const day = now().slice(0, 10);
  const exists = ctx.db.prepare('SELECT id FROM habit_logs WHERE habit_id = ? AND student_id = ? AND log_date = ?').get(habitId, studentId, day);
  if (!exists) ctx.db.prepare('INSERT INTO habit_logs (id, habit_id, section_id, student_id, log_date, done, device_id) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .run(crypto.randomUUID(), habitId, sec, studentId, day, done ? 1 : 0, ctx.deviceId);
  let garden = null;
  if (!exists && done) garden = growGarden(ctx, studentId, 'habits');
  events.record(ctx, 'habit.log', { habitId, done }, { studentId });
  return { logged: !exists, garden };
}

function saveVideoPosition(ctx, { moduleId, seconds }) {
  const studentId = requireStudent(ctx);
  events.record(ctx, 'video.position', { moduleId, seconds }, { studentId });
  return {};
}
function getVideoPosition(ctx, { moduleId }) {
  const studentId = requireStudent(ctx);
  const r = ctx.db.prepare("SELECT payload_json FROM activity_events WHERE student_id = ? AND type = 'video.position' AND json_extract(payload_json, '$.moduleId') = ? ORDER BY occurred_at DESC, rowid DESC LIMIT 1").get(studentId, moduleId);
  return { seconds: r ? JSON.parse(r.payload_json).seconds : 0 };
}

function markItem(ctx, { moduleId, itemType }) {
  const studentId = requireStudent(ctx);
  moduleRow(ctx, moduleId);
  ctx.db.prepare(`INSERT INTO progress (student_id, module_id, status, last_activity_at) VALUES (?, ?, 'in_progress', ?)
    ON CONFLICT(student_id, module_id) DO UPDATE SET last_activity_at = excluded.last_activity_at`).run(studentId, moduleId, now());
  events.record(ctx, 'item.view', { moduleId, itemType }, { studentId });
  return {};
}

module.exports = { assessmentStatus, isVisible, startAttempt, submitAnswer, finishAttempt, getProgress, getBadges, getGarden, listHabits, logHabit, saveVideoPosition, getVideoPosition, markItem, moduleRow };
