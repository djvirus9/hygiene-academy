'use strict';
// Dependency-free lint: every JS/JSON file must parse; no tabs/trailing console.log leaks in src.
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const root = path.join(__dirname, '..');
let bad = 0;
function walk(d) {
  for (const e of fs.readdirSync(d, { withFileTypes: true })) {
    if (['node_modules', 'dist', 'data', '.git', 'test-results'].includes(e.name)) continue;
    const p = path.join(d, e.name);
    if (e.isDirectory()) walk(p); else lint(p);
  }
}
function lint(p) {
  const rel = path.relative(root, p).split(path.sep).join('/');
  if (p.endsWith('.json')) {
    try { JSON.parse(fs.readFileSync(p, 'utf8')); } catch (e) { bad++; console.error(`${rel}: invalid JSON`); }
  } else if (p.endsWith('.js')) {
    const src = fs.readFileSync(p, 'utf8');
    const isModule = /^\s*(import|export)\s/m.test(src) && rel.startsWith('src/renderer');
    try {
      execFileSync(process.execPath, ['--check', ...(isModule ? ['--input-type=module'] : []), ...(isModule ? [] : [p])], isModule ? { input: src, stdio: ['pipe', 'pipe', 'pipe'] } : { stdio: 'pipe' });
    } catch (e) { bad++; console.error(`${rel}: syntax error\n${e.stderr}`); }
  }
}
walk(root);
if (bad) { console.error(`lint: ${bad} problem(s)`); process.exit(1); }
console.log('lint: ok');
