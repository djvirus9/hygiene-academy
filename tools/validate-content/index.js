'use strict';
const path = require('node:path');
const { validateContent } = require('../../src/main/services/content-validator');

const root = path.resolve(process.argv[2] || path.join(__dirname, '..', '..', 'content'));
const problems = validateContent(root);
if (problems.length) {
  for (const p of problems) console.error(`${p.file}\n  problem: ${p.problem}\n  fix:     ${p.fix}`);
  console.error(`content:validate: ${problems.length} problem(s)`);
  process.exit(1);
}
console.log('content:validate: ok');
