'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { validateContent } = require('./content-validator');

const sha = (s) => crypto.createHash('sha256').update(s).digest('hex');

/** Content roots, in priority order: later roots override earlier ones with the same relative path. */
function listModuleDirs(roots) {
  const found = new Map(); // rel -> abs
  for (const root of roots) {
    if (!fs.existsSync(root)) continue;
    for (const c of fs.readdirSync(root, { withFileTypes: true }).filter((d) => d.isDirectory() && !['games', 'teacher-media'].includes(d.name))) {
      for (const m of fs.readdirSync(path.join(root, c.name), { withFileTypes: true }).filter((d) => d.isDirectory())) {
        if (fs.existsSync(path.join(root, c.name, m.name, 'module.json'))) {
          found.set(`${c.name}/${m.name}`, { root, rel: `${c.name}/${m.name}`, abs: path.join(root, c.name, m.name) });
        }
      }
    }
  }
  return [...found.values()];
}

/**
 * Scan content roots, validate, and upsert modules/items/questions/options.
 * Idempotent. Modules whose files have problems are skipped (and reported).
 * Modules that disappeared are marked retired. Never touches teacher-created rows.
 */
function indexContent(db, roots, logger) {
  const now = new Date().toISOString();
  const summary = { indexed: 0, unchanged: 0, skipped: [], retired: 0 };
  const problemsByModule = new Map();
  for (const root of roots) {
    for (const p of validateContent(root)) {
      const key = p.file.split(path.sep).slice(0, 2).join('/');
      problemsByModule.set(`${root}|${key}`, (problemsByModule.get(`${root}|${key}`) || []).concat(p));
    }
  }

  const getMod = db.prepare('SELECT content_hash, path, status, source FROM modules WHERE id = ?');
  const upMod = db.prepare(`INSERT INTO modules (id, class_level_id, family, sort_order, version, status, source, content_hash, path, indexed_at)
    VALUES (@id, @class_level_id, @family, @sort_order, @version, @status, @source, @content_hash, @path, @indexed_at)
    ON CONFLICT(id) DO UPDATE SET class_level_id=excluded.class_level_id, family=excluded.family, sort_order=excluded.sort_order,
      version=excluded.version, status=excluded.status, source=excluded.source, content_hash=excluded.content_hash, path=excluded.path, indexed_at=excluded.indexed_at`);
  const delItems = db.prepare('DELETE FROM module_items WHERE module_id = ?');
  const insItem = db.prepare('INSERT INTO module_items (id, module_id, position, type, ref) VALUES (?, ?, ?, ?, ?)');
  const upQ = db.prepare(`INSERT INTO questions (id, module_id, type, difficulty, points, position, text_json, explanation_json, media_json, status, source, created_at, updated_at)
    VALUES (@id, @module_id, @type, @difficulty, @points, @position, @text_json, @explanation_json, @media_json, 'published', @source, @now, @now)
    ON CONFLICT(id) DO UPDATE SET module_id=excluded.module_id, type=excluded.type, difficulty=excluded.difficulty, points=excluded.points,
      position=excluded.position, text_json=excluded.text_json, explanation_json=excluded.explanation_json, media_json=excluded.media_json,
      status='published', updated_at=excluded.updated_at`);
  const delOpts = db.prepare('DELETE FROM question_options WHERE question_id = ?');
  const insOpt = db.prepare('INSERT INTO question_options (id, question_id, position, text_json, media_json, is_correct, order_index) VALUES (?, ?, ?, ?, NULL, ?, ?)');
  const deactivateQs = db.prepare("UPDATE questions SET status='inactive', updated_at=? WHERE module_id=? AND source=? AND id NOT IN (SELECT value FROM json_each(?))");

  const seen = new Set();
  const tx = db.transaction((entry, mod, quiz, hash) => {
    upMod.run({ id: mod.id, class_level_id: mod.classLevel, family: mod.family, sort_order: mod.order, version: mod.version, status: mod.status, source: mod.source === 'teacher' ? 'teacher' : 'pack', content_hash: hash, path: entry.rel, indexed_at: now });
    delItems.run(mod.id);
    mod.items.forEach((it, i) => insItem.run(`${mod.id}:${i}`, mod.id, i, it.type, it.key || it.file || it.habitId || it.gameId || ''));
    const ids = [];
    (quiz ? quiz.questions : []).forEach((q, pos) => {
      ids.push(q.id);
      upQ.run({
        id: q.id, module_id: mod.id, type: q.type, difficulty: q.difficulty, points: q.points, position: pos,
        source: mod.source === 'teacher' ? 'teacher' : 'pack',
        text_json: JSON.stringify(q.text), explanation_json: q.explanation ? JSON.stringify(q.explanation) : null,
        media_json: JSON.stringify({ audio: q.audio || null, audioExplanation: q.audioExplanation || null, image: q.image || null }), now,
      });
      delOpts.run(q.id);
      q.options.forEach((o, k) => insOpt.run(`${q.id}:${o.id}`, q.id, k, JSON.stringify({ ...o.text, id: o.id }), o.correct ? 1 : 0, o.order ?? null));
    });
    deactivateQs.run(now, mod.id, mod.source === 'teacher' ? 'teacher' : 'pack', JSON.stringify(ids));
  });

  for (const entry of listModuleDirs(roots)) {
    if (problemsByModule.has(`${entry.root}|${entry.rel}`)) {
      summary.skipped.push({ path: entry.rel, problems: problemsByModule.get(`${entry.root}|${entry.rel}`).map((p) => p.problem) });
      logger && logger.warn(`content skipped: ${entry.rel}`, problemsByModule.get(`${entry.root}|${entry.rel}`).map((p) => p.problem));
      continue;
    }
    const mod = JSON.parse(fs.readFileSync(path.join(entry.abs, 'module.json'), 'utf8'));
    seen.add(mod.id);
    const quizItem = mod.items.find((i) => i.type === 'quiz');
    const quizSrc = quizItem ? fs.readFileSync(path.join(entry.abs, quizItem.file), 'utf8') : '';
    const hash = sha(fs.readFileSync(path.join(entry.abs, 'module.json'), 'utf8') + quizSrc);
    const prev = getMod.get(mod.id);
    if (prev && prev.content_hash === hash && prev.path === entry.rel && prev.status === mod.status && prev.source === (mod.source === 'teacher' ? 'teacher' : 'pack')) { summary.unchanged++; continue; }
    tx(entry, mod, quizItem ? JSON.parse(quizSrc) : null, hash);
    summary.indexed++;
  }

  const retire = db.prepare("UPDATE modules SET status='retired', indexed_at=? WHERE id=?");
  for (const r of db.prepare("SELECT id FROM modules WHERE status != 'retired'").all()) {
    if (!seen.has(r.id) && ![...problemsByModule.keys()].length) { retire.run(now, r.id); summary.retired++; }
    else if (!seen.has(r.id)) {
      // Module is absent or invalid. Retire only if its folder is gone entirely.
      const row = db.prepare('SELECT path FROM modules WHERE id=?').get(r.id);
      if (!roots.some((root) => fs.existsSync(path.join(root, row.path, 'module.json')))) { retire.run(now, r.id); summary.retired++; }
    }
  }
  return summary;
}

function mediaUrl(rel) {
  return 'app-media://content/' + rel.split('/').map(encodeURIComponent).join('/');
}

/** Read a module from files (source of truth) and add media URLs. Never exposes answers. */
function readModule(db, roots, id) {
  const row = db.prepare('SELECT * FROM modules WHERE id = ?').get(id);
  if (!row) return null;
  const dir = roots.map((r) => path.join(r, row.path)).reverse().find((d) => fs.existsSync(path.join(d, 'module.json')));
  if (!dir) return null;
  const mod = JSON.parse(fs.readFileSync(path.join(dir, 'module.json'), 'utf8'));
  const u = (f) => (f ? mediaUrl(`${row.path}/${f}`) : null);
  return {
    id: mod.id, classLevel: mod.classLevel, family: mod.family, order: mod.order, status: mod.status,
    title: mod.title, description: mod.description, thumbnail: u(mod.thumbnail),
    items: mod.items.map((it) => {
      if (it.type === 'video') return { type: 'video', url: u(it.file), lowUrl: u(it.lowFile), captions: { hi: u(it.captions && it.captions.hi), en: u(it.captions && it.captions.en) } };
      if (it.type === 'reading') return { type: 'reading', key: it.key, text: it.text, audio: { hi: u(it.audio && it.audio.hi), en: u(it.audio && it.audio.en) } };
      if (it.type === 'quiz') return { type: 'quiz' };
      if (it.type === 'habit') return { type: 'habit', habitId: it.habitId };
      return { type: it.type, gameId: it.gameId };
    }),
  };
}

module.exports = { indexContent, readModule, listModuleDirs, mediaUrl };
