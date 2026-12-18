'use strict';
// Usage: node tools/narrate [contentDir] [--engine say|piper] [--dry]
// Regenerates only clips whose Hindi text hash differs from audio-manifest.json.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { textHash } = require('../../src/main/services/content-validator');
const { collectClips } = require('./collect');
const { engines } = require('./engines');

function run({ root, engineName = 'say', dry = false, log = console.log }) {
  const engine = engines[engineName];
  if (!engine) throw new Error(`unknown engine ${engineName}`);
  const result = { generated: [], skipped: [] };
  for (const cls of fs.readdirSync(root, { withFileTypes: true }).filter((d) => d.isDirectory())) {
    for (const m of fs.readdirSync(path.join(root, cls.name), { withFileTypes: true }).filter((d) => d.isDirectory())) {
      const dir = path.join(root, cls.name, m.name);
      if (!fs.existsSync(path.join(dir, 'module.json'))) continue;
      const manFile = path.join(dir, 'audio-manifest.json');
      const manifest = fs.existsSync(manFile) ? JSON.parse(fs.readFileSync(manFile, 'utf8')) : {};
      for (const { rel, text } of collectClips(dir)) {
        const out = path.join(dir, rel);
        const hash = textHash(text);
        if (manifest[rel] === hash && fs.existsSync(out)) { result.skipped.push(rel); continue; }
        log(`${dry ? 'would generate' : 'generating'} ${path.relative(root, out)}`);
        result.generated.push(path.relative(root, out));
        if (dry) continue;
        fs.mkdirSync(path.dirname(out), { recursive: true });
        const tmp = path.join(os.tmpdir(), `narrate-${process.pid}-${Date.now()}.${engine.ext}`);
        engine.synth(text, tmp);
        execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', tmp, '-ac', '1', '-ar', '24000', '-b:a', '64k', out]);
        fs.unlinkSync(tmp);
        manifest[rel] = hash;
      }
      if (!dry) fs.writeFileSync(manFile, JSON.stringify(manifest, null, 2) + '\n');
    }
  }
  return result;
}

if (require.main === module) {
  const args = process.argv.slice(2);
  const eIdx = args.indexOf('--engine');
  const root = path.resolve(args.find((a, i) => !a.startsWith('--') && args[i - 1] !== '--engine') || path.join(__dirname, '..', '..', 'content'));
  const r = run({ root, engineName: eIdx >= 0 ? args[eIdx + 1] : 'say', dry: args.includes('--dry') });
  console.log(`narrate: ${r.generated.length} generated, ${r.skipped.length} unchanged`);
}

module.exports = { run };
