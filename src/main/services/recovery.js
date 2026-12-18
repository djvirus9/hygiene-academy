'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { latestGoodAutoBackup, applyPendingRestore } = require('./backup');

/**
 * Open the database; if that fails (corrupt file, unreadable), offer to restore the newest automatic backup that
 * verifies. The broken file is kept aside as pre-restore-*.db, never deleted. `ask(backupPath)` returns true to restore.
 */
function openWithRecovery({ paths, logger, open, ask }) {
  try { return open(); } catch (first) {
    logger && logger.error('database open failed', first);
    const good = latestGoodAutoBackup(paths.backupDir);
    if (!good || !ask(good)) { first.recoverable = !!good; throw first; }
    fs.copyFileSync(good, path.join(paths.dataDir, 'restore-pending.db'));
    if (!applyPendingRestore({ dbPath: paths.dbPath, dataDir: paths.dataDir, backupDir: paths.backupDir, logger })) throw first;
    logger && logger.info('recovered from automatic backup', good);
    return open();
  }
}

module.exports = { openWithRecovery };
