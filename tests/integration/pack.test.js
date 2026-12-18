const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const AdmZip = require('adm-zip');
const { buildPack, importPack } = require('../../src/main/services/pack');

const CONTENT = path.join(__dirname, '..', '..', 'content');
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'ha-pk-'));
function build() {
  const out = path.join(tmp(), 'p.zip');
  buildPack({ contentRoot: CONTENT, outFile: out, packId: 'ha-test', version: '1.0.0', minAppVersion: '0.0.1' });
  return out;
}
const snapshot = (dir) => fs.existsSync(dir) ? JSON.stringify(fs.readdirSync(dir, { recursive: true }).sort()) : 'none';
const tamper = (zipFile, fn) => { const z = new AdmZip(zipFile); fn(z); const o = zipFile + '.t.zip'; z.writeZip(o); return o; };
const failsWith = (fn, key) => assert.throws(fn, (e) => e.messageKey === key, key);

test('build then dry-run import lists modules and changes nothing', () => {
  const target = tmp();
  const r = importPack({ zipFile: build(), targetRoot: target, appVersion: '0.0.1', dryRun: true });
  assert.deepStrictEqual(r.modules.map((m) => [m.id, m.status]).sort(), [['class-4-handwashing-01', 'new'], ['class-4-safe-water-01', 'new']]);
  assert.strictEqual(snapshot(target), '[]');
});

test('real import installs modules and the game; second import reports update', () => {
  const target = tmp(); const z = build();
  importPack({ zipFile: z, targetRoot: target, appVersion: '0.0.1' });
  assert.ok(fs.existsSync(path.join(target, 'class-4/module-01-clean-hands/lesson.mp4')));
  assert.ok(fs.existsSync(path.join(target, 'games/handwash-sequence.json')));
  const again = importPack({ zipFile: z, targetRoot: target, appVersion: '0.0.1', dryRun: true });
  assert.ok(again.modules.every((m) => m.status === 'update'));
});

test('tampered file is detected and nothing changes', () => {
  const target = tmp();
  const bad = tamper(build(), (z) => z.updateFile('class-4/module-02-safe-water/module.json', Buffer.from('{"x":1}')));
  failsWith(() => importPack({ zipFile: bad, targetRoot: target, appVersion: '0.0.1' }), 'pack.checksum');
  assert.strictEqual(snapshot(target), '[]');
});

test('unlisted file, missing manifest, zip-slip, newer minAppVersion, not a zip', () => {
  const target = tmp();
  failsWith(() => importPack({ zipFile: tamper(build(), (z) => z.addFile('extra.txt', Buffer.from('x'))), targetRoot: target, appVersion: '0.0.1' }), 'pack.unlistedFile');
  failsWith(() => importPack({ zipFile: tamper(build(), (z) => z.deleteFile('pack.json')), targetRoot: target, appVersion: '0.0.1' }), 'pack.noManifest');
  const slip = tamper(build(), (z) => { z.addFile('../../evil.txt', Buffer.from('x')); });
  // adm-zip strips '..' when writing, so the entry arrives as an unlisted file; either way it is rejected
  assert.throws(() => importPack({ zipFile: slip, targetRoot: target, appVersion: '0.0.1' }), (e) => ['pack.unsafePath', 'pack.unlistedFile'].includes(e.messageKey));
  assert.ok(!fs.existsSync(path.join(target, '..', 'evil.txt')));
  failsWith(() => importPack({ zipFile: build(), targetRoot: target, appVersion: '0.0.0' }), 'pack.tooNew');
  const junk = path.join(tmp(), 'j.zip'); fs.writeFileSync(junk, 'not a zip');
  failsWith(() => importPack({ zipFile: junk, targetRoot: target, appVersion: '0.0.1' }), 'pack.notZip');
  assert.strictEqual(snapshot(target), '[]');
});

test('a pack whose content fails the validator is rejected (checksums can be valid)', () => {
  const target = tmp();
  const z = new AdmZip(build());
  const man = JSON.parse(z.readAsText('pack.json'));
  const q = JSON.parse(z.readAsText('class-4/module-02-safe-water/quiz.json')); q.questions[0].options.forEach((o) => { o.correct = false; });
  const buf = Buffer.from(JSON.stringify(q));
  z.updateFile('class-4/module-02-safe-water/quiz.json', buf);
  man.files['class-4/module-02-safe-water/quiz.json'] = require('node:crypto').createHash('sha256').update(buf).digest('hex');
  z.updateFile('pack.json', Buffer.from(JSON.stringify(man)));
  const out = path.join(tmp(), 'v.zip'); z.writeZip(out);
  failsWith(() => importPack({ zipFile: out, targetRoot: target, appVersion: '0.0.1' }), 'pack.invalidContent');
  assert.strictEqual(snapshot(target), '[]');
});

test('teacher-owned module ids are skipped, never overwritten', () => {
  const target = tmp();
  const r = importPack({ zipFile: build(), targetRoot: target, appVersion: '0.0.1', existingTeacherModuleIds: new Set(['class-4-safe-water-01']) });
  assert.deepStrictEqual(r.conflicts, [{ id: 'class-4-safe-water-01', reason: 'teacher-owned' }]);
  assert.ok(!fs.existsSync(path.join(target, 'class-4/module-02-safe-water')));
});

test('builder refuses invalid source content', () => {
  const src = tmp(); fs.cpSync(CONTENT, src, { recursive: true });
  fs.rmSync(path.join(src, 'class-4/module-01-clean-hands/lesson.mp4'));
  assert.throws(() => buildPack({ contentRoot: src, outFile: path.join(tmp(), 'x.zip'), packId: 'x', version: '1.0.0' }), (e) => e.code === 'CONTENT_INVALID');
});
