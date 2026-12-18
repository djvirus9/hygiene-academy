'use strict';
const path = require('node:path');
const { check } = require('./rules');

const problems = check(path.join(__dirname, '..', '..'));
if (problems.length) {
  for (const p of problems) console.error(`${p.file}:${p.line} [${p.rule}] ${p.message}`);
  console.error(`arch-check: ${problems.length} problem(s)`);
  process.exit(1);
}
console.log('arch-check: ok');
