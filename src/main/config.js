'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

/**
 * Decide where data lives. Portable mode: a file named "portable.txt" next to the executable.
 * Pure function so it can be tested without Electron.
 */
function resolvePaths({ isPackaged, execDir, userDataDir, devRoot, overrideDir }) {
  let dataDir;
  let portable = false;
  if (overrideDir) {
    dataDir = overrideDir; // tests only (HA_DATA_DIR)
  } else if (isPackaged && execDir && fs.existsSync(path.join(execDir, 'portable.txt'))) {
    portable = true;
    dataDir = path.join(execDir, 'HygieneAcademyData');
  } else if (isPackaged) {
    dataDir = userDataDir;
  } else {
    dataDir = path.join(devRoot, 'data');
  }
  return {
    portable,
    dataDir,
    dbPath: path.join(dataDir, 'hygiene.db'),
    logDir: path.join(dataDir, 'logs'),
    backupDir: path.join(dataDir, 'backups'),
    userContentDir: path.join(dataDir, 'content'),
  };
}

function ensureDirs(p) {
  for (const d of [p.dataDir, p.logDir, p.backupDir, p.userContentDir]) {
    fs.mkdirSync(d, { recursive: true });
  }
}

/** One-time device id, persisted in a small file (also mirrored into settings later). */
function getDeviceId(dataDir) {
  const f = path.join(dataDir, 'device_id');
  try {
    const v = fs.readFileSync(f, 'utf8').trim();
    if (v) return v;
  } catch (_) { /* create below */ }
  const id = crypto.randomUUID();
  fs.writeFileSync(f, id + '\n');
  return id;
}

module.exports = { resolvePaths, ensureDirs, getDeviceId };
