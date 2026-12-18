const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const Database = require('better-sqlite3');
const { openDatabase } = require('../../src/main/db/database');
const { autoBackup } = require('../../src/main/services/backup');

test('daily backup: once per day, keeps 7, restorable copy opens with data', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ha-bk-'));
  const db = openDatabase(path.join(dir, 'x.db'));
  db.prepare("INSERT INTO sections (id, class_level_id, academic_year_id, name) VALUES ('s','class-4','ay-default','A')").run();
  const backupDir = path.join(dir, 'backups');
  const first = await autoBackup({ db, backupDir, now: new Date('2025-03-01T08:00:00Z') });
  assert.ok(first.file);
  assert.ok((await autoBackup({ db, backupDir, now: new Date('2025-03-01T18:00:00Z') })).skipped);
  for (let d = 2; d <= 10; d++) await autoBackup({ db, backupDir, now: new Date(`2025-03-${String(d).padStart(2, '0')}T08:00:00Z`) });
  assert.strictEqual(fs.readdirSync(backupDir).length, 7);
  const newest = path.join(backupDir, fs.readdirSync(backupDir).sort().pop());
  const b = new Database(newest, { readonly: true });
  assert.strictEqual(b.prepare('SELECT COUNT(*) c FROM sections').get().c, 1);
  assert.strictEqual(b.pragma('integrity_check', { simple: true }), 'ok');
});
