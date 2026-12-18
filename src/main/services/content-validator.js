'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const FAMILIES = ['hand', 'water', 'dental', 'food', 'personal', 'school', 'habits'];
const CLASSES = ['kindergarten', 'class-1', 'class-2', 'class-3', 'class-4', 'class-5', 'class-6', 'class-7', 'class-8', 'advanced'];
const ITEM_TYPES = ['video', 'reading', 'quiz', 'game', 'activity', 'habit'];
const Q_TYPES = ['single', 'multi', 'truefalse', 'image', 'sequence', 'scenario'];
const STATUSES = ['draft', 'published', 'retired'];
const MAX_VIDEO_BYTES = 30 * 1024 * 1024;
const MAX_AUDIO_KBPS = 80;

const textHash = (s) => crypto.createHash('sha256').update(s, 'utf8').digest('hex');

/** Parse the first MPEG audio frame. Returns { kbps, channels } or null. */
function mp3Info(file) {
  const buf = fs.readFileSync(file);
  let i = 0;
  if (buf.slice(0, 3).toString() === 'ID3') {
    i = 10 + ((buf[6] & 0x7f) << 21 | (buf[7] & 0x7f) << 14 | (buf[8] & 0x7f) << 7 | (buf[9] & 0x7f));
  }
  for (; i < buf.length - 4; i++) {
    if (buf[i] === 0xff && (buf[i + 1] & 0xe0) === 0xe0) {
      const ver = (buf[i + 1] >> 3) & 3;      // 3 = MPEG1, 2 = MPEG2, 0 = MPEG2.5
      const layer = (buf[i + 1] >> 1) & 3;    // 1 = layer III
      const br = (buf[i + 2] >> 4) & 15;
      if (layer !== 1 || br === 0 || br === 15 || ver === 1) continue;
      const mpeg1 = ver === 3;
      const table = mpeg1
        ? [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320]
        : [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160];
      return { kbps: table[br], channels: ((buf[i + 3] >> 6) & 3) === 3 ? 1 : 2 };
    }
  }
  return null;
}

function validateContent(root) {
  const problems = [];
  const add = (file, problem, fix) => problems.push({ file: path.relative(root, file) || file, problem, fix });
  const moduleIds = new Map();
  const questionIds = new Map();

  if (!fs.existsSync(root)) return problems;
  const classDirs = fs.readdirSync(root, { withFileTypes: true }).filter((d) => d.isDirectory() && !['games', 'teacher-media'].includes(d.name));
  const gamesDir = path.join(root, 'games');
  if (fs.existsSync(gamesDir)) for (const f of fs.readdirSync(gamesDir).filter((x) => x.endsWith('.json'))) validateGame(path.join(gamesDir, f));

  for (const cd of classDirs) {
    const classPath = path.join(root, cd.name);
    if (!CLASSES.includes(cd.name)) { add(classPath, `unknown class folder "${cd.name}"`, `rename to one of ${CLASSES.join(', ')}`); continue; }
    for (const md of fs.readdirSync(classPath, { withFileTypes: true }).filter((d) => d.isDirectory())) {
      validateModule(path.join(classPath, md.name), cd.name);
    }
  }

  function readJson(file) {
    try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) {
      add(file, e.code === 'ENOENT' ? 'file is missing' : `invalid JSON (${e.message})`, 'fix the file');
      return null;
    }
  }

  /** Resolve a path inside the module folder; reports escapes and missing files. */
  function mediaPath(dir, rel, file, what) {
    if (typeof rel !== 'string' || !rel) { add(file, `${what}: path missing`, 'add the file path'); return null; }
    const abs = path.resolve(dir, rel);
    if (path.isAbsolute(rel) || !abs.startsWith(dir + path.sep)) { add(file, `${what}: path escapes the module folder (${rel})`, 'use a relative path inside the module folder'); return null; }
    if (!fs.existsSync(abs)) { add(file, `${what}: file not found (${rel})`, 'add the file or fix the path'); return null; }
    return abs;
  }

  function needHindi(map, file, what) {
    if (!map || typeof map !== 'object' || typeof map.hi !== 'string' || !map.hi.trim()) {
      add(file, `${what}: Hindi text missing`, 'add a non-empty "hi" value (English alone is not enough)');
      return false;
    }
    return true;
  }

  function checkAudio(dir, manifest, rel, text, file, what, relaxed) {
    const abs = mediaPath(dir, rel, file, `${what} narration`);
    if (!abs) return;
    const info = mp3Info(abs);
    if (!info) add(file, `${what} narration: not a valid MP3 (${rel})`, 'regenerate with tools/narrate');
    else {
      if (info.channels !== 1) add(file, `${what} narration: not mono (${rel})`, 'export mono audio');
      if (info.kbps > MAX_AUDIO_KBPS) add(file, `${what} narration: bitrate ${info.kbps} kbps is above ${MAX_AUDIO_KBPS} (${rel})`, 'encode at about 64 kbps');
    }
    const key = rel.replace(/\\/g, '/');
    if (!relaxed && (!manifest || manifest[key] !== textHash(text))) add(file, `${what} narration is stale or not in audio-manifest.json (${rel})`, 'run: npm run narrate');
  }

  function validateGame(file) {
    const g = readJson(file);
    if (!g) return;
    if (g.schemaVersion !== 1) add(file, 'schemaVersion must be 1', 'set "schemaVersion": 1');
    if (g.type !== 'order-steps') add(file, `unknown game type "${g.type}"`, 'use "order-steps"');
    if (g.id !== path.basename(file, '.json')) add(file, 'game id must match the file name', 'rename the file or fix id');
    needHindi(g.title, file, 'title');
    needHindi(g.prompt, file, 'prompt');
    const steps = Array.isArray(g.steps) ? g.steps : [];
    if (steps.length < 2) add(file, 'needs at least two steps', 'add steps');
    const orders = steps.map((x) => x.order).sort((a, b) => a - b);
    if (!orders.every((v, i) => v === i + 1)) add(file, 'step "order" values must be 1..n with no gaps or duplicates', 'fix order values');
    steps.forEach((x) => needHindi(x.text, file, `step ${x.id}`));
  }

  function validateModule(dir, classFolder) {
    const modFile = path.join(dir, 'module.json');
    const mod = readJson(modFile);
    if (!mod) return;
    if (mod.schemaVersion !== 1) add(modFile, 'schemaVersion must be 1', 'set "schemaVersion": 1');
    if (typeof mod.id !== 'string' || !/^[a-z0-9][a-z0-9-]*$/.test(mod.id)) add(modFile, 'id must be a slug', 'use lowercase letters, digits and dashes');
    else if (moduleIds.has(mod.id)) add(modFile, `duplicate module id ${mod.id} (also in ${moduleIds.get(mod.id)})`, 'make ids unique');
    else moduleIds.set(mod.id, path.relative(root, modFile));
    if (mod.classLevel !== classFolder) add(modFile, `classLevel "${mod.classLevel}" does not match folder "${classFolder}"`, 'move the module or fix classLevel');
    if (!FAMILIES.includes(mod.family)) add(modFile, `family must be one of ${FAMILIES.join(', ')}`, 'fix family');
    if (!STATUSES.includes(mod.status)) add(modFile, `status must be one of ${STATUSES.join(', ')}`, 'fix status');
    if (!Number.isInteger(mod.order) || !Number.isInteger(mod.version)) add(modFile, 'order and version must be integers', 'fix numbers');
    needHindi(mod.title, modFile, 'title');
    needHindi(mod.description, modFile, 'description');
    const teacher = mod.source === 'teacher'; // teacher-made: no review block, thumbnail, narration or captions required
    if (mod.status === 'published' && !teacher) {
      const r = mod.review || {};
      if (!r.educator || !r.healthReviewer || !r.reviewedOn) add(modFile, 'published module has an incomplete review block', 'fill review.educator, healthReviewer and reviewedOn, or set status to draft');
    }
    if (mod.thumbnail !== undefined) {
      const t = mediaPath(dir, mod.thumbnail, modFile, 'thumbnail');
      if (t && !/\.(svg|webp)$/i.test(t)) add(modFile, 'thumbnail must be SVG or WebP', 'convert the thumbnail');
    } else if (!teacher) add(modFile, 'thumbnail missing', 'add "thumbnail": "thumbnail.svg"');

    let manifest = null;
    const manFile = path.join(dir, 'audio-manifest.json');
    if (fs.existsSync(manFile)) manifest = readJson(manFile);

    if (!Array.isArray(mod.items) || !mod.items.length) { add(modFile, 'items must be a non-empty list', 'add items'); return; }
    const keys = new Set();
    mod.items.forEach((it, n) => {
      const where = `items[${n}]`;
      if (!ITEM_TYPES.includes(it.type)) { add(modFile, `${where}: unknown type "${it.type}"`, `use one of ${ITEM_TYPES.join(', ')}`); return; }
      if (it.type === 'video') {
        const v = mediaPath(dir, it.file, modFile, `${where} video`);
        if (v && fs.statSync(v).size > MAX_VIDEO_BYTES) add(modFile, `${where}: video is larger than 30 MB`, 'compress to 720p at about 1 Mbps');
        if (it.lowFile) mediaPath(dir, it.lowFile, modFile, `${where} low-quality video`);
        for (const loc of ['hi', 'en']) if (it.captions && it.captions[loc]) mediaPath(dir, it.captions[loc], modFile, `${where} ${loc} captions`);
        if (!teacher && (!it.captions || !it.captions.hi)) add(modFile, `${where}: Hindi captions missing`, 'add captions.hi');
      } else if (it.type === 'reading') {
        if (!it.key || keys.has(it.key)) add(modFile, `${where}: reading needs a unique key`, 'add a unique "key"');
        keys.add(it.key);
        if (needHindi(it.text, modFile, `${where} reading text`)) {
          if (it.audio && it.audio.hi) checkAudio(dir, manifest, it.audio.hi, it.text.hi, modFile, `${where} reading`, teacher);
          else if (!teacher) add(modFile, `${where}: narration (audio.hi) missing`, 'run: npm run narrate');
        }
      } else if (it.type === 'quiz') {
        validateQuiz(dir, it.file, mod, manifest, teacher);
      } else if (it.type === 'habit' && !it.habitId) add(modFile, `${where}: habitId missing`, 'add habitId');
      else if (it.type === 'game') {
        if (!it.gameId) add(modFile, `${where}: gameId missing`, 'add gameId');
        else if (!fs.existsSync(path.join(root, 'games', `${it.gameId}.json`))) add(modFile, `${where}: game "${it.gameId}" not found in content/games`, 'add the game file');
      }
    });
  }

  function validateQuiz(dir, rel, mod, manifest, teacher) {
    const file = path.join(dir, rel || 'quiz.json');
    const quiz = readJson(file);
    if (!quiz) return;
    if (quiz.schemaVersion !== 1) add(file, 'schemaVersion must be 1', 'set "schemaVersion": 1');
    if (quiz.moduleId !== mod.id) add(file, `moduleId "${quiz.moduleId}" does not match module "${mod.id}"`, 'fix moduleId');
    if (!Array.isArray(quiz.questions) || (!quiz.questions.length && !teacher)) { add(file, 'questions must be a non-empty list', 'add questions'); return; }
    for (const q of quiz.questions) {
      const w = `question ${q.id}`;
      if (typeof q.id !== 'string' || !q.id) { add(file, 'question without id', 'add id'); continue; }
      if (questionIds.has(q.id)) add(file, `duplicate question id ${q.id} (also in ${questionIds.get(q.id)})`, 'make ids unique');
      else questionIds.set(q.id, path.relative(root, file));
      if (!Q_TYPES.includes(q.type)) { add(file, `${w}: unknown type "${q.type}"`, `use one of ${Q_TYPES.join(', ')}`); continue; }
      if (!Number.isInteger(q.points) || q.points < 1) add(file, `${w}: points must be a positive integer`, 'fix points');
      if (![1, 2, 3].includes(q.difficulty)) add(file, `${w}: difficulty must be 1, 2 or 3`, 'fix difficulty');
      if (needHindi(q.text, file, `${w} text`)) {
        if (q.audio && q.audio.hi) checkAudio(dir, manifest, q.audio.hi, q.text.hi, file, w, teacher);
        else if (!teacher) add(file, `${w}: narration (audio.hi) missing`, 'run: npm run narrate');
      }
      const opts = Array.isArray(q.options) ? q.options : [];
      if (opts.length < 2) add(file, `${w}: needs at least two options`, 'add options');
      const seen = new Set();
      opts.forEach((o) => {
        if (!o.id || seen.has(o.id)) add(file, `${w}: option ids must be unique and present`, 'fix option ids');
        seen.add(o.id);
        needHindi(o.text, file, `${w} option ${o.id}`);
      });
      const correct = opts.filter((o) => o.correct === true).length;
      if ((q.type === 'single' || q.type === 'truefalse' || q.type === 'image' || q.type === 'scenario') && correct !== 1) add(file, `${w}: needs exactly one correct option (has ${correct})`, 'mark exactly one option correct');
      if (q.type === 'truefalse' && opts.length !== 2) add(file, `${w}: true/false needs exactly two options`, 'use two options');
      if (q.type === 'multi' && correct < 1) add(file, `${w}: multi needs at least one correct option`, 'mark a correct option');
      if (q.type === 'sequence') {
        const orders = opts.map((o) => o.order).sort((a, b) => a - b);
        if (!orders.every((v, i) => v === i + 1)) add(file, `${w}: sequence "order" values must be 1..${opts.length} with no gaps or duplicates`, 'fix order values');
      }
      if (q.image !== undefined) {
        const img = mediaPath(dir, q.image, file, `${w} image`);
        if (img && !/\.(svg|webp|png|jpe?g)$/i.test(img)) add(file, `${w}: image must be SVG, WebP, PNG or JPEG`, 'convert the image');
      }
      if (q.explanation !== undefined) {
        if (needHindi(q.explanation, file, `${w} explanation`)) {
          if (q.audioExplanation && q.audioExplanation.hi) checkAudio(dir, manifest, q.audioExplanation.hi, q.explanation.hi, file, `${w} explanation`, teacher);
          else if (!teacher) add(file, `${w}: explanation narration missing`, 'run: npm run narrate');
        }
      } else if (!teacher) add(file, `${w}: explanation missing`, 'add a kind explanation (hi and en)');
    }
  }

  return problems;
}

module.exports = { validateContent, mp3Info, textHash };
