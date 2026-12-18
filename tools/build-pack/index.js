'use strict';
// Usage: node tools/build-pack <packId> <version> <out.zip> [contentDir] [module folder ...]
const path = require('node:path');
const { buildPack } = require('../../src/main/services/pack');

const [packId, version, out, dir, ...mods] = process.argv.slice(2);
if (!packId || !version || !out) { console.error('usage: build-pack <packId> <version> <out.zip> [contentDir] [class/module ...]'); process.exit(2); }
try {
  const m = buildPack({ contentRoot: path.resolve(dir || path.join(__dirname, '..', '..', 'content')), outFile: path.resolve(out), packId, version, modules: mods.length ? mods : undefined });
  console.log(`built ${out}: ${Object.keys(m.files).length} files`);
} catch (e) {
  console.error(e.message); for (const p of e.problems || []) console.error(`  ${p.file}: ${p.problem}`); process.exit(1);
}
