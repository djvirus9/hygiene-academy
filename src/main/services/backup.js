'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const Database = require('better-sqlite3');

const KEEP = 7;
const rmDb = (f) => { for (const x of ['', '-wal', '-shm']) fs.rmSync(f + x, { force: true }); };

/** Daily rolling backup using SQLite's online backup API. At most one per calendar day, keeps the newest 7. */
async function autoBackup({ db, backupDir, logger, now = new Date() }) {
  fs.mkdirSync(backupDir, { recursive: true });
  const day = now.toISOString().slice(0, 10);
  const exists = db.prepare("SELECT id FROM backups_log WHERE kind = 'auto' AND status = 'ok' AND substr(created_at, 1, 10) = ?").get(day);
  if (exists) return { skipped: true };
  const file = path.join(backupDir, `auto-${now.toISOString().replace(/[:.]/g, '-')}.db`);
  const id = crypto.randomUUID();
  try {
    await db.backup(file);
    const check = new Database(file, { readonly: true });
    const ok = check.pragma('integrity_check', { simple: true }) === 'ok';
    check.close();
    for (const x of ['-wal', '-shm']) fs.rmSync(file + x, { force: true });
    if (!ok) throw new Error('backup failed integrity check');
    db.prepare('INSERT INTO backups_log (id, created_at, kind, path, size_bytes, status) VALUES (?, ?, ?, ?, ?, ?)').run(id, now.toISOString(), 'auto', file, fs.statSync(file).size, 'ok');
  } catch (e) {
    logger && logger.error('auto backup failed', e);
    try { rmDb(file); } catch (_) { /* ignore */ }
    db.prepare('INSERT INTO backups_log (id, created_at, kind, path, size_bytes, status) VALUES (?, ?, ?, ?, NULL, ?)').run(id, now.toISOString(), 'auto', file, 'failed');
    return { failed: true };
  }
  const old = db.prepare("SELECT id, path FROM backups_log WHERE kind = 'auto' AND status = 'ok' ORDER BY created_at DESC LIMIT -1 OFFSET ?").all(KEEP);
  for (const o of old) {
    try { rmDb(o.path); } catch (_) { /* ignore */ }
    db.prepare("UPDATE backups_log SET status = 'pruned' WHERE id = ?").run(o.id);
  }
  return { file };
}

module.exports = { autoBackup, KEEP };
