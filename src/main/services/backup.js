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

/* ---------- password protection (AES-256-GCM, scrypt-derived key) ---------- */
const MAGIC = Buffer.from('HABK1\0');
const fail = (code) => Object.assign(new Error(code), { code });

function encryptBuffer(plain, password) {
  const salt = crypto.randomBytes(16); const iv = crypto.randomBytes(12);
  const key = crypto.scryptSync(password, salt, 32);
  const c = crypto.createCipheriv('aes-256-gcm', key, iv);
  const ct = Buffer.concat([c.update(plain), c.final()]);
  return Buffer.concat([MAGIC, salt, iv, c.getAuthTag(), ct]);
}
function decryptBuffer(buf, password) {
  const salt = buf.slice(6, 22); const iv = buf.slice(22, 34); const tag = buf.slice(34, 50);
  const d = crypto.createDecipheriv('aes-256-gcm', crypto.scryptSync(password, salt, 32), iv);
  d.setAuthTag(tag);
  try { return Buffer.concat([d.update(buf.slice(50)), d.final()]); } catch (_) { throw fail('BACKUP_PASSWORD'); }
}
function isEncrypted(file) {
  const fd = fs.openSync(file, 'r'); const b = Buffer.alloc(6); fs.readSync(fd, b, 0, 6, 0); fs.closeSync(fd);
  return b.equals(MAGIC);
}

/* ---------- manual backup, restore ---------- */

function metadataFor(db, version, deviceId) {
  const count = (t) => db.prepare(`SELECT COUNT(*) c FROM ${t}`).get().c;
  return { app: 'hygiene-academy', appVersion: version, deviceId, createdAt: new Date().toISOString(),
    schema: db.prepare('SELECT id FROM schema_migrations ORDER BY id DESC LIMIT 1').get().id,
    counts: { students: count('students'), attempts: count('attempts'), events: count('activity_events') } };
}

/** Write <dest> (a .hab file = db + metadata in one JSON-less container: db file plus .json sidecar). */
async function manualBackup({ db, destFile, version, deviceId, password }) {
  const plainFile = password ? `${destFile}.tmp-${process.pid}` : destFile;
  await db.backup(plainFile);
  if (password) {
    fs.writeFileSync(destFile, encryptBuffer(fs.readFileSync(plainFile), password));
    for (const x of ['', '-wal', '-shm']) fs.rmSync(plainFile + x, { force: true });
  }
  const meta = metadataFor(db, version, deviceId);
  meta.encrypted = !!password;
  meta.sha256 = crypto.createHash('sha256').update(fs.readFileSync(destFile)).digest('hex');
  fs.writeFileSync(destFile + '.json', JSON.stringify(meta, null, 2));
  return meta;
}

/** Validate a backup file. Returns metadata or throws a coded error. */
function verifyBackup(file, password) {
  if (!fs.existsSync(file)) throw fail('BACKUP_MISSING');
  const metaFile = file + '.json';
  if (fs.existsSync(metaFile)) {
    const meta = JSON.parse(fs.readFileSync(metaFile, 'utf8'));
    if (crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex') !== meta.sha256) throw fail('BACKUP_CHECKSUM');
  }
  let target = file; let tmp = null;
  if (isEncrypted(file)) {
    if (!password) throw fail('BACKUP_NEEDS_PASSWORD');
    tmp = path.join(require('node:os').tmpdir(), `ha-verify-${process.pid}-${Date.now()}.db`);
    fs.writeFileSync(tmp, decryptBuffer(fs.readFileSync(file), password));
    target = tmp;
  }
  try { return verifyPlain(target); } finally { if (tmp) for (const x of ['', '-wal', '-shm']) fs.rmSync(tmp + x, { force: true }); }
}

function verifyPlain(file) {
  let d;
  try { d = new Database(file, { readonly: true, fileMustExist: true }); } catch (_) { throw fail('BACKUP_INVALID'); }
  try {
    if (d.pragma('integrity_check', { simple: true }) !== 'ok') throw fail('BACKUP_CORRUPT');
    d.prepare('SELECT COUNT(*) FROM students').get();
  } catch (e) { if (String(e.code).startsWith('BACKUP_')) throw e; throw fail('BACKUP_INVALID'); } finally { d.close(); }
  return true;
}

/** Stage a restore: verified copy placed next to the DB. Applied by applyPendingRestore at next start. */
function stageRestore({ file, dataDir, password }) {
  verifyBackup(file, password);
  const pending = path.join(dataDir, 'restore-pending.db');
  if (isEncrypted(file)) fs.writeFileSync(pending, decryptBuffer(fs.readFileSync(file), password));
  else fs.copyFileSync(file, pending);
  return pending;
}

/** Run before the DB is opened. Keeps the old DB as a pre-restore safety copy. Returns true if a restore was applied. */
function applyPendingRestore({ dbPath, dataDir, backupDir, logger }) {
  const pending = path.join(dataDir, 'restore-pending.db');
  if (!fs.existsSync(pending)) return false;
  try {
    verifyBackup(pending);
    fs.mkdirSync(backupDir, { recursive: true });
    if (fs.existsSync(dbPath)) {
      const keep = path.join(backupDir, `pre-restore-${Date.now()}.db`);
      for (const x of ['', '-wal', '-shm']) if (fs.existsSync(dbPath + x)) fs.renameSync(dbPath + x, keep + x);
    }
    fs.renameSync(pending, dbPath);
    logger && logger.info('restore applied');
    return true;
  } catch (e) {
    logger && logger.error('restore failed; keeping current database', e);
    fs.rmSync(pending, { force: true });
    return false;
  }
}

module.exports.manualBackup = manualBackup;
module.exports.verifyBackup = verifyBackup;
module.exports.stageRestore = stageRestore;
module.exports.applyPendingRestore = applyPendingRestore;
module.exports.isEncrypted = isEncrypted;

/** Newest automatic backup that passes verification, or null. Used for corrupt-database recovery. */
function latestGoodAutoBackup(backupDir) {
  if (!fs.existsSync(backupDir)) return null;
  const files = fs.readdirSync(backupDir).filter((f) => /^auto-.*\.db$/.test(f)).sort().reverse();
  for (const f of files) { try { verifyBackup(path.join(backupDir, f)); return path.join(backupDir, f); } catch (_) { /* try older */ } }
  return null;
}
module.exports.latestGoodAutoBackup = latestGoodAutoBackup;
