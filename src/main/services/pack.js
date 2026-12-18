'use strict';
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const AdmZip = require('adm-zip');
const { validateContent } = require('./content-validator');
const { AppError } = require('../../shared/result');

const MAX_TOTAL_BYTES = 600 * 1024 * 1024;
const MAX_ENTRIES = 5000;
const sha256 = (buf) => crypto.createHash('sha256').update(buf).digest('hex');

function semverGte(a, b) {
  const pa = String(a).split('.').map(Number); const pb = String(b).split('.').map(Number);
  for (let i = 0; i < 3; i++) { if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) > (pb[i] || 0); }
  return true;
}

function walkFiles(dir, base = dir, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walkFiles(p, base, out); else out.push(path.relative(base, p).split(path.sep).join('/'));
  }
  return out;
}

/**
 * Build a pack zip from a content root. `modules` is a list of "class-4/module-01-clean-hands" folders
 * (default: all). Games referenced by the modules are included. Validates first and refuses an invalid source.
 */
function buildPack({ contentRoot, outFile, packId, version, minAppVersion = '0.0.1', modules, license = 'CC-BY-SA-4.0' }) {
  const problems = validateContent(contentRoot);
  if (problems.length) throw Object.assign(new Error('content has problems'), { code: 'CONTENT_INVALID', problems });
  const dirs = [];
  for (const c of fs.readdirSync(contentRoot, { withFileTypes: true }).filter((d) => d.isDirectory() && d.name !== 'games')) {
    for (const m of fs.readdirSync(path.join(contentRoot, c.name), { withFileTypes: true }).filter((d) => d.isDirectory())) {
      const rel = `${c.name}/${m.name}`;
      if (!modules || modules.includes(rel)) dirs.push(rel);
    }
  }
  const files = {};
  const zip = new AdmZip();
  const add = (rel) => { const buf = fs.readFileSync(path.join(contentRoot, rel)); files[rel] = sha256(buf); zip.addFile(rel, buf); };
  const games = new Set();
  for (const d of dirs) {
    for (const f of walkFiles(path.join(contentRoot, d))) add(`${d}/${f}`);
    const mod = JSON.parse(fs.readFileSync(path.join(contentRoot, d, 'module.json'), 'utf8'));
    for (const it of mod.items) if (it.type === 'game') games.add(it.gameId);
  }
  for (const g of games) { const rel = `games/${g}.json`; if (fs.existsSync(path.join(contentRoot, rel))) add(rel); }
  const manifest = { packId, version, minAppVersion, locales: ['hi', 'en'], license, files };
  zip.addFile('pack.json', Buffer.from(JSON.stringify(manifest, null, 2)));
  zip.writeZip(outFile);
  return manifest;
}

function safeEntryName(name) {
  if (name.includes('\0') || name.includes('\\') || path.posix.isAbsolute(name) || /^[A-Za-z]:/.test(name)) return false;
  return !path.posix.normalize(name).split('/').some((s) => s === '..') && path.posix.normalize(name) === name;
}

/**
 * Validate (and optionally install) a pack. Nothing is changed unless every check passes and dryRun is false.
 * Steps: entry safety, manifest, minAppVersion, checksums, staging, content validator, conflict check, atomic swap.
 */
function importPack({ zipFile, targetRoot, appVersion, existingTeacherModuleIds = new Set(), dryRun = false, workDir = os.tmpdir() }) {
  const bad = (key, details) => new AppError('CONTENT_INVALID', key, details);
  let zip;
  try { zip = new AdmZip(zipFile); } catch (_) { throw bad('pack.notZip'); }
  const entries = zip.getEntries().filter((e) => !e.isDirectory);
  if (entries.length > MAX_ENTRIES) throw bad('pack.tooBig');
  let total = 0;
  for (const e of entries) {
    if (!safeEntryName(e.entryName)) throw bad('pack.unsafePath', { file: e.entryName });
    total += e.header.size;
    if (total > MAX_TOTAL_BYTES) throw bad('pack.tooBig');
  }
  const manEntry = entries.find((e) => e.entryName === 'pack.json');
  if (!manEntry) throw bad('pack.noManifest');
  let manifest;
  try { manifest = JSON.parse(manEntry.getData().toString('utf8')); } catch (_) { throw bad('pack.noManifest'); }
  if (!manifest.packId || !manifest.version || typeof manifest.files !== 'object' || !manifest.files) throw bad('pack.noManifest');
  if (manifest.minAppVersion && !semverGte(appVersion, manifest.minAppVersion)) throw bad('pack.tooNew', { need: manifest.minAppVersion });

  const listed = new Set(Object.keys(manifest.files));
  for (const e of entries) if (e.entryName !== 'pack.json' && !listed.has(e.entryName)) throw bad('pack.unlistedFile', { file: e.entryName });
  for (const [rel, hash] of Object.entries(manifest.files)) {
    const e = entries.find((x) => x.entryName === rel);
    if (!e) throw bad('pack.missingFile', { file: rel });
    if (sha256(e.getData()) !== hash) throw bad('pack.checksum', { file: rel });
  }

  const staging = fs.mkdtempSync(path.join(workDir, 'ha-pack-'));
  try {
    for (const e of entries) {
      if (e.entryName === 'pack.json') continue;
      const dest = path.join(staging, e.entryName);
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      fs.writeFileSync(dest, e.getData());
    }
    const problems = validateContent(staging);
    if (problems.length) throw bad('pack.invalidContent', { problems: problems.slice(0, 20) });

    const modules = [];
    const conflicts = [];
    for (const c of fs.existsSync(staging) ? fs.readdirSync(staging, { withFileTypes: true }).filter((d) => d.isDirectory() && d.name !== 'games') : []) {
      for (const m of fs.readdirSync(path.join(staging, c.name), { withFileTypes: true }).filter((d) => d.isDirectory())) {
        const rel = `${c.name}/${m.name}`;
        const mod = JSON.parse(fs.readFileSync(path.join(staging, rel, 'module.json'), 'utf8'));
        if (existingTeacherModuleIds.has(mod.id)) { conflicts.push({ id: mod.id, reason: 'teacher-owned' }); continue; }
        modules.push({ id: mod.id, rel, status: fs.existsSync(path.join(targetRoot, rel)) ? 'update' : 'new', title: mod.title });
      }
    }
    const summary = { packId: manifest.packId, version: manifest.version, modules, conflicts };
    if (dryRun) return summary;

    // Atomic-ish swap: move old folders aside, move new in, delete old only after everything succeeded.
    const moved = [];
    const installed = [];
    try {
      const items = modules.map((m) => ({ from: path.join(staging, m.rel), to: path.join(targetRoot, m.rel) }));
      const gdir = path.join(staging, 'games');
      if (fs.existsSync(gdir)) for (const g of fs.readdirSync(gdir)) items.push({ from: path.join(gdir, g), to: path.join(targetRoot, 'games', g) });
      for (const it of items) {
        fs.mkdirSync(path.dirname(it.to), { recursive: true });
        if (fs.existsSync(it.to)) { const old = `${it.to}.old-${process.pid}`; fs.renameSync(it.to, old); moved.push({ old, to: it.to }); }
        fs.cpSync(it.from, it.to, { recursive: true });
        installed.push(it.to);
      }
    } catch (e) {
      for (const p of installed) fs.rmSync(p, { recursive: true, force: true });
      for (const m of moved) { fs.rmSync(m.to, { recursive: true, force: true }); fs.renameSync(m.old, m.to); }
      throw e;
    }
    for (const m of moved) fs.rmSync(m.old, { recursive: true, force: true });
    return summary;
  } finally {
    fs.rmSync(staging, { recursive: true, force: true });
  }
}

module.exports = { buildPack, importPack, semverGte };
