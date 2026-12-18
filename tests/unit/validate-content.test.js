const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { validateContent } = require('../../src/main/services/content-validator');
const { run } = require('../../tools/narrate');
const HAS_FFMPEG = require('node:child_process').spawnSync('ffmpeg', ['-version']).status === 0;

const SRC = path.join(__dirname, '..', '..', 'content');
const M1 = 'class-4/module-01-clean-hands';
const M2 = 'class-4/module-02-safe-water';

function copy() {
  const dst = fs.mkdtempSync(path.join(os.tmpdir(), 'ha-content-'));
  fs.cpSync(SRC, dst, { recursive: true });
  return dst;
}
const rj = (root, f) => JSON.parse(fs.readFileSync(path.join(root, f), 'utf8'));
const wj = (root, f, o) => fs.writeFileSync(path.join(root, f), JSON.stringify(o, null, 2));
function broken(mutate) { const r = copy(); mutate(r); return validateContent(r).map((p) => p.problem).join('\n'); }

test('shipped sample content is valid', () => {
  assert.deepStrictEqual(validateContent(SRC), []);
});

test('invalid JSON and wrong schemaVersion', () => {
  assert.match(broken((r) => fs.writeFileSync(path.join(r, M1, 'module.json'), '{bad')), /invalid JSON/);
  assert.match(broken((r) => { const m = rj(r, `${M1}/module.json`); m.schemaVersion = 2; wj(r, `${M1}/module.json`, m); }), /schemaVersion/);
});
test('duplicate module id and question id', () => {
  assert.match(broken((r) => { const m = rj(r, `${M2}/module.json`); m.id = 'class-4-handwashing-01'; wj(r, `${M2}/module.json`, m); }), /duplicate module id/);
  assert.match(broken((r) => { const q = rj(r, `${M2}/quiz.json`); q.questions[1].id = 'c4-sw-001'; wj(r, `${M2}/quiz.json`, q); }), /duplicate question id/);
});
test('class folder mismatch and quiz moduleId mismatch', () => {
  assert.match(broken((r) => { const m = rj(r, `${M1}/module.json`); m.classLevel = 'class-5'; wj(r, `${M1}/module.json`, m); }), /does not match folder/);
  assert.match(broken((r) => { const q = rj(r, `${M1}/quiz.json`); q.moduleId = 'x'; wj(r, `${M1}/quiz.json`, q); }), /moduleId/);
});
test('missing Hindi (English alone fails)', () => {
  assert.match(broken((r) => { const m = rj(r, `${M1}/module.json`); delete m.title.hi; wj(r, `${M1}/module.json`, m); }), /title: Hindi text missing/);
  assert.match(broken((r) => { const q = rj(r, `${M1}/quiz.json`); q.questions[0].options[0].text = { en: 'x' }; wj(r, `${M1}/quiz.json`, q); }), /option a: Hindi/);
  assert.match(broken((r) => { const q = rj(r, `${M1}/quiz.json`); delete q.questions[0].explanation.hi; wj(r, `${M1}/quiz.json`, q); }), /explanation: Hindi/);
});
test('missing media', () => {
  assert.match(broken((r) => fs.rmSync(path.join(r, M1, 'lesson.mp4'))), /file not found \(lesson\.mp4\)/);
  assert.match(broken((r) => fs.rmSync(path.join(r, M1, 'captions-hi.vtt'))), /captions/);
  assert.match(broken((r) => fs.rmSync(path.join(r, M1, 'thumbnail.svg'))), /thumbnail/);
});
test('missing and stale narration', () => {
  assert.match(broken((r) => fs.rmSync(path.join(r, M1, 'audio/q001.hi.mp3'))), /narration.*not found/);
  assert.match(broken((r) => { const q = rj(r, `${M1}/quiz.json`); q.questions[0].text.hi += ' बदला'; wj(r, `${M1}/quiz.json`, q); }), /stale/);
  assert.match(broken((r) => { const q = rj(r, `${M1}/quiz.json`); delete q.questions[0].audio; wj(r, `${M1}/quiz.json`, q); }), /audio\.hi\) missing/);
});
test('question structure rules', () => {
  const mut = (fn) => broken((r) => { const q = rj(r, `${M1}/quiz.json`); fn(q); wj(r, `${M1}/quiz.json`, q); });
  assert.match(mut((q) => { q.questions[0].options.forEach((o) => { o.correct = false; }); }), /exactly one correct/);
  assert.match(mut((q) => { q.questions[0].options.forEach((o) => { o.correct = true; }); }), /exactly one correct/);
  assert.match(mut((q) => { q.questions[2].options[1].order = 4; }), /no gaps or duplicates/);
  assert.match(mut((q) => { q.questions[0].options = [q.questions[0].options[0]]; }), /at least two options/);
  assert.match(broken((r) => { const q = rj(r, `${M2}/quiz.json`); q.questions[3].options.forEach((o) => { o.correct = false; }); wj(r, `${M2}/quiz.json`, q); }), /multi needs at least one correct/);
});
test('audio spec: stereo or high bitrate fails', { skip: !HAS_FFMPEG }, () => {
  const { execFileSync } = require('node:child_process');
  assert.match(broken((r) => {
    const f = path.join(r, M1, 'audio/intro.hi.mp3'); const t = f + '.tmp.mp3';
    execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', f, '-ac', '2', '-b:a', '128k', t]); fs.renameSync(t, f);
  }), /not mono|bitrate/);
});
test('published module needs a complete review block; path escape fails', () => {
  assert.match(broken((r) => { const m = rj(r, `${M1}/module.json`); m.status = 'published'; wj(r, `${M1}/module.json`, m); }), /incomplete review/);
  assert.match(broken((r) => { const m = rj(r, `${M1}/module.json`); m.items[0].file = '../../../etc/passwd'; wj(r, `${M1}/module.json`, m); }), /escapes the module folder/);
});

test('narrate regenerates only the changed clip', { skip: process.platform !== 'darwin' || !HAS_FFMPEG }, () => {
  const r = copy();
  assert.strictEqual(run({ root: r, log() {} }).generated.length, 0);
  const q = rj(r, `${M2}/quiz.json`); q.questions[0].text.hi = 'पीने का पानी कैसे रखें?'; wj(r, `${M2}/quiz.json`, q);
  const res = run({ root: r, log() {} });
  assert.deepStrictEqual(res.generated, [`${M2}/audio/q001.hi.mp3`]);
  assert.deepStrictEqual(validateContent(r), []);
});
