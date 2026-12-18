const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..', '..');

test('required root files exist', () => {
  for (const f of ['AGENTS.md', 'PROJECT_BRIEF.md', 'ROADMAP.md', 'README.md', 'LICENSE', 'CHANGELOG.md', '.nvmrc']) {
    assert.ok(fs.existsSync(path.join(root, f)), `${f} missing`);
  }
});

test('all 13 ADR stubs exist', () => {
  const n = fs.readdirSync(path.join(root, 'docs', 'adr')).filter((f) => /^\d{3}-.*\.md$/.test(f));
  assert.strictEqual(n.length, 13);
});
