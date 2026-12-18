'use strict';
// Usage: node tools/import-pack <pack.zip> <targetContentDir> [--apply]   (default is a dry run)
const path = require('node:path');
const { importPack } = require('../../src/main/services/pack');
const pkg = require('../../package.json');

const args = process.argv.slice(2);
const [zip, target] = args.filter((a) => !a.startsWith('--'));
if (!zip || !target) { console.error('usage: import-pack <pack.zip> <targetContentDir> [--apply]'); process.exit(2); }
try {
  const r = importPack({ zipFile: path.resolve(zip), targetRoot: path.resolve(target), appVersion: pkg.version, dryRun: !args.includes('--apply') });
  console.log(`${args.includes('--apply') ? 'installed' : 'dry run'}: ${r.packId} ${r.version}`);
  for (const m of r.modules) console.log(`  ${m.status}: ${m.id}`);
  for (const c of r.conflicts) console.log(`  skipped ${c.id} (${c.reason})`);
} catch (e) { console.error(`${e.messageKey || e.message}`, e.details ? JSON.stringify(e.details) : ''); process.exit(1); }
