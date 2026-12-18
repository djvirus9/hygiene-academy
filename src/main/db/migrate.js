'use strict';
const fs = require('node:fs');
const path = require('node:path');

const DEFAULT_DIR = path.join(__dirname, 'migrations');

class SchemaTooNewError extends Error {
  constructor(unknown) {
    super(`Database is newer than this app understands: ${unknown.join(', ')}`);
    this.name = 'SchemaTooNewError';
    this.code = 'SCHEMA_TOO_NEW';
  }
}

function listMigrations(dir = DEFAULT_DIR) {
  return fs.readdirSync(dir)
    .filter((f) => /^\d{3}_.+\.sql$/.test(f))
    .sort()
    .map((f) => ({ id: f.replace(/\.sql$/, ''), sql: fs.readFileSync(path.join(dir, f), 'utf8') }));
}

/** Apply pending migrations, each inside its own transaction. Returns ids applied now. */
function migrate(db, dir = DEFAULT_DIR) {
  db.exec('CREATE TABLE IF NOT EXISTS schema_migrations (id TEXT PRIMARY KEY, applied_at TEXT NOT NULL)');
  const migrations = listMigrations(dir);
  const known = new Set(migrations.map((m) => m.id));
  const applied = db.prepare('SELECT id FROM schema_migrations').all().map((r) => r.id);
  const unknown = applied.filter((id) => !known.has(id));
  if (unknown.length) throw new SchemaTooNewError(unknown);

  const done = new Set(applied);
  const ran = [];
  const mark = db.prepare('INSERT INTO schema_migrations (id, applied_at) VALUES (?, ?)');
  for (const m of migrations) {
    if (done.has(m.id)) continue;
    db.exec('BEGIN');
    try {
      db.exec(m.sql);
      mark.run(m.id, new Date().toISOString());
      db.exec('COMMIT');
    } catch (e) {
      db.exec('ROLLBACK');
      e.message = `Migration ${m.id} failed: ${e.message}`;
      throw e;
    }
    ran.push(m.id);
  }
  return ran;
}

module.exports = { migrate, listMigrations, SchemaTooNewError };
