const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const Database = require('better-sqlite3');
const { openDatabase } = require('../../src/main/db/database');
const { migrate, SchemaTooNewError } = require('../../src/main/db/migrate');

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'ha-db-'));
const fresh = () => openDatabase(path.join(tmp(), 't.db'));
const now = '2025-01-01T00:00:00.000Z';

function seedSection(db) {
  db.prepare("INSERT INTO sections (id, class_level_id, academic_year_id, name) VALUES ('s1','class-4','ay-default','A')").run();
}
function addStudent(db, id, roll) {
  db.prepare("INSERT INTO students (id, display_name, roll_number, section_id, device_id, created_at, updated_at) VALUES (?, 'Asha', ?, 's1', 'd', ?, ?)").run(id, roll, now, now);
}

test('empty DB reaches latest schema; re-run is a no-op', () => {
  const db = fresh();
  const n = db.prepare('SELECT COUNT(*) c FROM schema_migrations').get().c;
  assert.ok(n >= 3);
  assert.deepStrictEqual(migrate(db), []);
  assert.strictEqual(db.pragma('foreign_keys', { simple: true }), 1);
  assert.strictEqual(db.pragma('journal_mode', { simple: true }), 'wal');
});

test('failing migration rolls back and is not recorded', () => {
  const dir = tmp();
  fs.writeFileSync(path.join(dir, '001_a.sql'), 'CREATE TABLE a (x);');
  fs.writeFileSync(path.join(dir, '002_bad.sql'), 'CREATE TABLE b (x); INSERT INTO nope VALUES (1);');
  const db = new Database(':memory:');
  assert.throws(() => migrate(db, dir), /002_bad/);
  assert.strictEqual(db.prepare("SELECT COUNT(*) c FROM sqlite_master WHERE name='b'").get().c, 0);
  assert.deepStrictEqual(db.prepare('SELECT id FROM schema_migrations').all().map((r) => r.id), ['001_a']);
});

test('refuses a database newer than the app', () => {
  const db = fresh();
  db.prepare("INSERT INTO schema_migrations VALUES ('999_future', ?)").run(now);
  assert.throws(() => migrate(db), SchemaTooNewError);
});

test('seeds ten class levels with correct bands', () => {
  const db = fresh();
  const rows = db.prepare('SELECT id, age_band FROM class_levels ORDER BY sort_order').all();
  assert.strictEqual(rows.length, 10);
  const band = Object.fromEntries(rows.map((r) => [r.id, r.age_band]));
  assert.strictEqual(band.kindergarten, 'A');
  assert.strictEqual(band['class-3'], 'B');
  assert.strictEqual(band['class-8'], 'C');
  assert.strictEqual(band.advanced, 'ADV');
  assert.strictEqual(db.prepare('SELECT COUNT(*) c FROM badges').get().c, 8);
});

test('unique roll per section', () => {
  const db = fresh(); seedSection(db);
  addStudent(db, 'u1', '1');
  assert.throws(() => addStudent(db, 'u2', '1'), /UNIQUE/);
});

test('json_valid rejects bad JSON', () => {
  const db = fresh();
  assert.throws(() => db.prepare("INSERT INTO activity_events (id, type, payload_json, occurred_at, device_id) VALUES ('x','t','{bad',?, 'd')").run(now), /CHECK/);
});

test('foreign keys enforced', () => {
  const db = fresh();
  assert.throws(() => db.prepare("INSERT INTO sections (id, class_level_id, academic_year_id, name) VALUES ('s','nope','ay-default','A')").run(), /FOREIGN KEY/);
});

test('activity_events is append-only', () => {
  const db = fresh();
  db.prepare("INSERT INTO activity_events (id, type, occurred_at, device_id) VALUES ('e1','t',?, 'd')").run(now);
  assert.throws(() => db.prepare("UPDATE activity_events SET type='x'").run(), /append-only/);
  assert.throws(() => db.prepare('DELETE FROM activity_events').run(), /append-only/);
});

test('online backup produces an openable DB', async () => {
  const db = fresh(); seedSection(db);
  const f = path.join(tmp(), 'b.db');
  await db.backup(f);
  const b = new Database(f, { readonly: true });
  assert.strictEqual(b.prepare('SELECT COUNT(*) c FROM sections').get().c, 1);
});
