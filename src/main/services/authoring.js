'use strict';
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { AppError } = require('../../shared/result');
const { indexContent, readModule } = require('./content');
const { mp3Info } = require('./content-validator');
const { buildPack } = require('./pack');

const now = () => new Date().toISOString();
const FAMILIES = ['hand', 'water', 'dental', 'food', 'personal', 'school', 'habits'];
const LIMITS = { image: 2 * 1024 * 1024, audio: 1024 * 1024, video: 30 * 1024 * 1024 };
const bad = (key, details) => new AppError('VALIDATION', key, details);

const userRoot = (ctx) => ctx.paths.userContentDir;
const mediaDir = (ctx) => path.join(userRoot(ctx), 'teacher-media');

/* ---------------- media import ---------------- */

function sniffImage(buf) {
  if (buf.length > 4 && buf.readUInt32BE(0) === 0x89504e47) return 'png';
  if (buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'jpg';
  if (buf.length > 12 && buf.slice(0, 4).toString() === 'RIFF' && buf.slice(8, 12).toString() === 'WEBP') return 'webp';
  const head = buf.slice(0, 2048).toString('utf8').trimStart();
  if (head.startsWith('<') && /<svg[\s>]/i.test(buf.toString('utf8'))) {
    const all = buf.toString('utf8');
    if (/<script|\son\w+\s*=|javascript:|<foreignObject|<iframe|<!ENTITY/i.test(all)) throw bad('media.unsafeSvg');
    return 'svg';
  }
  return null;
}

/** Validate a media file by content, not just extension. Returns { ext }. Throws plain-message errors. */
function checkMedia(kind, file) {
  const st = fs.statSync(file);
  if (!LIMITS[kind]) throw bad('media.wrongType');
  if (st.size > LIMITS[kind]) throw bad('media.tooBig', { maxMb: Math.round(LIMITS[kind] / 1048576) });
  const buf = fs.readFileSync(file);
  if (kind === 'image') {
    const ext = sniffImage(buf);
    if (!ext) throw bad('media.wrongType');
    return { ext };
  }
  if (kind === 'audio') {
    const info = path.extname(file).toLowerCase() === '.mp3' ? mp3Info(file) : null;
    if (!info) throw bad('media.wrongType');
    if (info.channels !== 1 || info.kbps > 80) throw bad('media.audioSpec');
    if ((st.size * 8) / (info.kbps * 1000) > 120) throw bad('media.tooLong');
    return { ext: 'mp3' };
  }
  if (buf.length < 12 || buf.slice(4, 8).toString() !== 'ftyp') throw bad('media.wrongType');
  return { ext: 'mp4' };
}

async function importMedia(ctx, { kind }) {
  const filters = { image: [{ name: 'Image', extensions: ['png', 'jpg', 'jpeg', 'webp', 'svg'] }], audio: [{ name: 'MP3', extensions: ['mp3'] }], video: [{ name: 'MP4', extensions: ['mp4'] }] }[kind];
  const r = await ctx.dialog.showOpenDialog({ properties: ['openFile'], filters });
  if (r.canceled || !r.filePaths[0]) return { imported: false };
  return { imported: true, ...copyMedia(ctx, kind, r.filePaths[0]) };
}

function copyMedia(ctx, kind, file) {
  const { ext } = checkMedia(kind, file);
  fs.mkdirSync(mediaDir(ctx), { recursive: true });
  const name = `${crypto.randomUUID()}.${ext}`;
  fs.copyFileSync(file, path.join(mediaDir(ctx), name));
  return { ref: `teacher-media/${name}` };
}

function resolveRef(ctx, ref) {
  if (typeof ref !== 'string' || !/^teacher-media\/[0-9a-f-]{36}\.(png|jpg|webp|svg|mp3|mp4)$/.test(ref)) throw bad('media.badRef');
  const f = path.join(userRoot(ctx), ref);
  if (!fs.existsSync(f)) throw bad('media.badRef');
  return f;
}

/* ---------------- modules ---------------- */

function teacherModule(ctx, id) {
  const m = ctx.db.prepare('SELECT * FROM modules WHERE id = ?').get(id);
  if (!m) throw new AppError('NOT_FOUND', 'error.notFound');
  if (m.source !== 'teacher') throw new AppError('FORBIDDEN', 'author.packReadOnly');
  return m;
}

function writeModuleFiles(ctx, mod, questions) {
  const dir = path.join(userRoot(ctx), mod.classLevel, mod.id);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'module.json'), JSON.stringify(mod.json, null, 2));
  fs.writeFileSync(path.join(dir, 'quiz.json'), JSON.stringify({ schemaVersion: 1, moduleId: mod.id, passPercent: 60, questions }, null, 2));
}

function createModule(ctx, { classLevelId, family, titleHi, titleEn, descHi, descEn }) {
  if (!FAMILIES.includes(family)) throw bad('error.validation');
  if (!ctx.db.prepare('SELECT 1 FROM class_levels WHERE id = ?').get(classLevelId)) throw new AppError('NOT_FOUND', 'error.notFound');
  if (!titleHi || !titleHi.trim()) throw bad('author.hindiRequired');
  const id = `t-${crypto.randomUUID().slice(0, 8)}`;
  const order = (ctx.db.prepare('SELECT MAX(sort_order) m FROM modules WHERE class_level_id = ?').get(classLevelId).m || 0) + 1;
  const json = {
    schemaVersion: 1, id, source: 'teacher', classLevel: classLevelId, family, order, version: 1, status: 'draft',
    title: clean({ hi: titleHi.trim(), en: titleEn }), description: clean({ hi: (descHi || titleHi).trim(), en: descEn }),
    items: [{ type: 'quiz', file: 'quiz.json' }], review: {},
  };
  writeModuleFiles(ctx, { id, classLevel: classLevelId, json }, []);
  reindex(ctx);
  return { id };
}

const clean = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => typeof v === 'string' && v.trim()).map(([k, v]) => [k, v.trim()]));

function readJson(ctx, m) { return JSON.parse(fs.readFileSync(path.join(userRoot(ctx), m.path, 'module.json'), 'utf8')); }

function updateModule(ctx, { id, family, titleHi, titleEn, descHi, descEn, status, videoRef }) {
  const m = teacherModule(ctx, id);
  const json = readJson(ctx, m);
  if (family) { if (!FAMILIES.includes(family)) throw bad('error.validation'); json.family = family; }
  if (titleHi !== undefined || titleEn !== undefined) {
    const hi = (titleHi ?? json.title.hi); if (!hi || !hi.trim()) throw bad('author.hindiRequired');
    json.title = clean({ hi, en: titleEn ?? json.title.en });
  }
  if (descHi !== undefined || descEn !== undefined) json.description = clean({ hi: descHi ?? json.description.hi ?? json.title.hi, en: descEn ?? json.description.en });
  if (videoRef) {
    const src = resolveRef(ctx, videoRef);
    if (!videoRef.endsWith('.mp4')) throw bad('media.wrongType');
    fs.copyFileSync(src, path.join(userRoot(ctx), m.path, 'lesson.mp4'));
    json.items = json.items.filter((i) => i.type !== 'video');
    json.items.unshift({ type: 'video', file: 'lesson.mp4' });
  }
  if (status) {
    if (!['draft', 'published'].includes(status)) throw bad('error.validation');
    if (status === 'published') {
      const n = ctx.db.prepare("SELECT COUNT(*) c FROM questions WHERE module_id = ? AND status = 'published'").get(id).c;
      if (!n) throw bad('author.needQuestion');
    }
    json.status = status;
  }
  json.version += 1;
  fs.writeFileSync(path.join(userRoot(ctx), m.path, 'module.json'), JSON.stringify(json, null, 2));
  reindex(ctx);
  return {};
}

function reindex(ctx) { return indexContent(ctx.db, ctx.contentRoots, ctx.logger); }

function listModules(ctx, { classLevelId } = {}) {
  const rows = ctx.db.prepare(`SELECT id, class_level_id AS classLevelId, family, status, source,
      (SELECT COUNT(*) FROM questions q WHERE q.module_id = modules.id AND q.status = 'published') AS questions
    FROM modules WHERE status != 'retired' ${classLevelId ? 'AND class_level_id = ?' : ''} ORDER BY class_level_id, sort_order`).all(...(classLevelId ? [classLevelId] : []));
  return rows.map((r) => { const m = readModule(ctx.db, ctx.contentRoots, r.id); return { ...r, title: m ? m.title : { hi: r.id }, assessment: ctx.db.prepare('SELECT value FROM settings WHERE key = ?').get(`assess:${r.id}`)?.value === 'on' }; });
}

/** What a student would see: the module as the student API returns it, plus questions with answers for the teacher. */
function previewModule(ctx, { id }) {
  const m = readModule(ctx.db, ctx.contentRoots, id);
  if (!m) throw new AppError('NOT_FOUND', 'error.notFound');
  return { module: m, questions: listQuestions(ctx, { moduleId: id }).filter((q) => q.status === 'published') };
}

/* ---------------- questions ---------------- */

const TYPES = ['single', 'truefalse', 'multi', 'sequence', 'image'];

function validateQuestion(input) {
  if (!TYPES.includes(input.type)) throw bad('error.validation');
  if (!input.textHi || !input.textHi.trim()) throw bad('author.hindiRequired');
  const opts = input.options || [];
  if (opts.length < 2 || opts.length > 8) throw bad('author.optionCount');
  if (opts.some((o) => !o.textHi || !o.textHi.trim())) throw bad('author.hindiRequired');
  const correct = opts.filter((o) => o.correct).length;
  if (['single', 'truefalse', 'image'].includes(input.type) && correct !== 1) throw bad('author.oneCorrect');
  if (input.type === 'truefalse' && opts.length !== 2) throw bad('author.optionCount');
  if (input.type === 'multi' && correct < 1) throw bad('author.oneCorrect');
  if (input.type === 'image' && !input.imageRef) throw bad('author.needImage');
}

function saveQuestion(ctx, input) {
  validateQuestion(input);
  const mod = ctx.db.prepare('SELECT id, source FROM modules WHERE id = ? AND status != ?').get(input.moduleId, 'retired');
  if (!mod) throw new AppError('NOT_FOUND', 'error.notFound');
  let id = input.id;
  if (id) {
    const ex = ctx.db.prepare('SELECT source, module_id FROM questions WHERE id = ?').get(id);
    if (!ex) throw new AppError('NOT_FOUND', 'error.notFound');
    if (ex.source !== 'teacher') throw new AppError('FORBIDDEN', 'author.packReadOnly');
    if (ex.module_id !== input.moduleId) throw bad('error.validation');
  } else id = `t-${crypto.randomUUID()}`;
  if (input.imageRef) resolveRef(ctx, input.imageRef);
  if (input.audioRef) resolveRef(ctx, input.audioRef);
  const t = now();
  const text = JSON.stringify(clean({ hi: input.textHi, en: input.textEn }));
  const expl = input.explanationHi && input.explanationHi.trim() ? JSON.stringify(clean({ hi: input.explanationHi, en: input.explanationEn })) : null;
  const media = JSON.stringify({ audio: input.audioRef ? { hi: input.audioRef } : null, audioExplanation: null, image: input.imageRef || null, abs: true });
  const pos = input.id ? null : (ctx.db.prepare('SELECT MAX(position) m FROM questions WHERE module_id = ?').get(input.moduleId).m ?? -1) + 1;
  ctx.db.transaction(() => {
    ctx.db.prepare(`INSERT INTO questions (id, module_id, type, difficulty, points, position, text_json, explanation_json, media_json, status, source, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, COALESCE(?, 0), ?, ?, ?, 'published', 'teacher', ?, ?)
      ON CONFLICT(id) DO UPDATE SET type=excluded.type, difficulty=excluded.difficulty, points=excluded.points, text_json=excluded.text_json,
        explanation_json=excluded.explanation_json, media_json=excluded.media_json, updated_at=excluded.updated_at`)
      .run(id, input.moduleId, input.type, input.difficulty || 1, input.points || 10, pos, text, expl, media, t, t);
    ctx.db.prepare('DELETE FROM question_options WHERE question_id = ?').run(id);
    input.options.forEach((o, i) => {
      const oid = `o${i + 1}`;
      ctx.db.prepare('INSERT INTO question_options (id, question_id, position, text_json, media_json, is_correct, order_index) VALUES (?, ?, ?, ?, NULL, ?, ?)')
        .run(`${id}:${oid}`, id, i, JSON.stringify({ ...clean({ hi: o.textHi, en: o.textEn }), id: oid }), input.type === 'sequence' ? 0 : (o.correct ? 1 : 0), input.type === 'sequence' ? i + 1 : null);
    });
  })();
  syncModule(ctx, input.moduleId);
  return { id };
}

function listQuestions(ctx, { moduleId }) {
  const qs = ctx.db.prepare('SELECT * FROM questions WHERE module_id = ? ORDER BY position, created_at').all(moduleId);
  const opts = ctx.db.prepare('SELECT * FROM question_options WHERE question_id = ? ORDER BY position');
  const modPath = (ctx.db.prepare('SELECT path FROM modules WHERE id = ?').get(moduleId) || {}).path;
  const { mediaUrl } = require('./content');
  return qs.map((q) => {
    const media = q.media_json ? JSON.parse(q.media_json) : {};
    // Teacher media is always addressed by its stable teacher-media/ name (sync copies it into the module folder under the same file name).
    const norm = (ref) => (ref && q.source === 'teacher' && !ref.startsWith('teacher-media/') ? `teacher-media/${path.basename(ref)}` : ref);
    const urlOf = (ref) => (!ref ? null : media.abs || q.source === 'teacher' ? mediaUrl(norm(ref)) : mediaUrl(`${modPath}/${ref}`));
    return {
      id: q.id, type: q.type, points: q.points, difficulty: q.difficulty, status: q.status, editable: q.source === 'teacher',
      text: JSON.parse(q.text_json), explanation: q.explanation_json ? JSON.parse(q.explanation_json) : null,
      imageRef: norm(media.image) || null, imageUrl: urlOf(media.image), audioRef: media.audio && media.audio.hi ? norm(media.audio.hi) : null, hasAudio: !!(media.audio && media.audio.hi),
      options: opts.all(q.id).map((o) => { const t = JSON.parse(o.text_json); const oid = t.id; delete t.id; return { id: oid, text: t, correct: !!o.is_correct, order: o.order_index }; }),
    };
  });
}

function duplicateQuestion(ctx, { id }) {
  const q = listQuestions(ctx, { moduleId: ctx.db.prepare('SELECT module_id m FROM questions WHERE id = ?').get(id)?.m ?? '' }).find((x) => x.id === id);
  if (!q) throw new AppError('NOT_FOUND', 'error.notFound');
  const moduleId = ctx.db.prepare('SELECT module_id m FROM questions WHERE id = ?').get(id).m;
  return saveQuestion(ctx, {
    moduleId, type: q.type, textHi: q.text.hi, textEn: q.text.en, explanationHi: q.explanation && q.explanation.hi, explanationEn: q.explanation && q.explanation.en,
    points: q.points, difficulty: q.difficulty, imageRef: q.imageRef && q.imageRef.startsWith('teacher-media/') ? q.imageRef : undefined,
    options: q.options.map((o) => ({ textHi: o.text.hi, textEn: o.text.en, correct: o.correct })),
  });
}

function setQuestionStatus(ctx, { id, status }) {
  const q = ctx.db.prepare('SELECT source, module_id FROM questions WHERE id = ?').get(id);
  if (!q) throw new AppError('NOT_FOUND', 'error.notFound');
  if (q.source !== 'teacher') throw new AppError('FORBIDDEN', 'author.packReadOnly');
  ctx.db.prepare('UPDATE questions SET status = ?, updated_at = ? WHERE id = ?').run(status, now(), id);
  syncModule(ctx, q.module_id);
  return {};
}

function reorderQuestions(ctx, { moduleId, ids }) {
  const own = new Set(ctx.db.prepare("SELECT id FROM questions WHERE module_id = ?").all(moduleId).map((r) => r.id));
  if (ids.some((i) => !own.has(i)) || new Set(ids).size !== ids.length) throw bad('error.validation');
  const up = ctx.db.prepare('UPDATE questions SET position = ?, updated_at = ? WHERE id = ?');
  ctx.db.transaction(() => ids.forEach((qid, i) => up.run(i, now(), qid)))();
  syncModule(ctx, moduleId);
  return {};
}

/** Mirror a teacher module's questions to quiz.json (and copy media in) so the folder is a valid, exportable module. */
function syncModule(ctx, moduleId) {
  const m = ctx.db.prepare('SELECT * FROM modules WHERE id = ?').get(moduleId);
  if (!m || m.source !== 'teacher') return;
  const dir = path.join(userRoot(ctx), m.path);
  const mediaOut = path.join(dir, 'media');
  const rows = ctx.db.prepare("SELECT * FROM questions WHERE module_id = ? AND status = 'published' ORDER BY position, created_at").all(moduleId);
  const copy = (ref) => {
    if (!ref) return undefined;
    if (!ref.startsWith('teacher-media/')) return ref;
    fs.mkdirSync(mediaOut, { recursive: true });
    fs.copyFileSync(path.join(userRoot(ctx), ref), path.join(mediaOut, path.basename(ref)));
    return `media/${path.basename(ref)}`;
  };
  const optsStmt = ctx.db.prepare('SELECT * FROM question_options WHERE question_id = ? ORDER BY position');
  const questions = rows.map((q) => {
    const media = q.media_json ? JSON.parse(q.media_json) : {};
    const out = {
      id: q.id, type: q.type, difficulty: q.difficulty, points: q.points, text: JSON.parse(q.text_json),
      options: optsStmt.all(q.id).map((o) => { const t = JSON.parse(o.text_json); const oid = t.id; delete t.id; return q.type === 'sequence' ? { id: oid, order: o.order_index, text: t } : { id: oid, correct: !!o.is_correct, text: t }; }),
    };
    if (q.explanation_json) out.explanation = JSON.parse(q.explanation_json);
    if (media.image) out.image = copy(media.image);
    if (media.audio && media.audio.hi) out.audio = { hi: copy(media.audio.hi) };
    return out;
  });
  fs.writeFileSync(path.join(dir, 'quiz.json'), JSON.stringify({ schemaVersion: 1, moduleId, passPercent: 60, questions }, null, 2));
  reindex(ctx);
}

/* ---------------- export ---------------- */

function exportPackFile(ctx, { moduleIds, outFile, packId, version }) {
  const stage = fs.mkdtempSync(path.join(os.tmpdir(), 'ha-exp-'));
  try {
    const rels = [];
    for (const id of moduleIds) {
      const m = teacherModule(ctx, id);
      syncModule(ctx, id);
      fs.cpSync(path.join(userRoot(ctx), m.path), path.join(stage, m.path), { recursive: true });
      rels.push(m.path);
    }
    return buildPack({ contentRoot: stage, outFile, packId: packId || `teacher-${Date.now()}`, version: version || '1.0.0', modules: rels });
  } catch (e) {
    if (e.code === 'CONTENT_INVALID') throw new AppError('CONTENT_INVALID', 'pack.invalidContent', { problems: (e.problems || []).slice(0, 10) });
    throw e;
  } finally { fs.rmSync(stage, { recursive: true, force: true }); }
}

module.exports = { importMedia, copyMedia, checkMedia, createModule, updateModule, listModules, previewModule, saveQuestion, listQuestions, duplicateQuestion, setQuestionStatus, reorderQuestions, syncModule, exportPackFile, reindex };
