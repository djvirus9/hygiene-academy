'use strict';
const Database = require('better-sqlite3');
const { migrate } = require('./migrate');

/** Open the database: WAL, foreign keys, integrity check, then migrate. */
function openDatabase(file, { migrationsDir, logger } = {}) {
  const db = new Database(file);
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');
  const check = db.pragma('integrity_check', { simple: true });
  if (check !== 'ok') {
    db.close();
    const e = new Error(`Database integrity check failed: ${check}`);
    e.code = 'DB_CORRUPT';
    throw e;
  }
  const ran = migrate(db, migrationsDir);
  if (logger && ran.length) logger.info(`migrations applied: ${ran.join(', ')}`);
  return db;
}

/** Online backup using SQLite's backup API (safe while the DB is in use). */
async function backupTo(db, destFile) {
  await db.backup(destFile);
}

module.exports = { openDatabase, backupTo };
