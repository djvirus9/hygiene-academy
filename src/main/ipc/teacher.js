'use strict';
const fs = require('node:fs');
const path = require('node:path');
const v = require('../../shared/validators');
const { AppError } = require('../../shared/result');
const T = require('../services/teacher');
const students = require('../services/students');
const content = require('../services/content');
const backup = require('../services/backup');

const id = v.str({ min: 1, max: 80 });
const name = v.str({ min: 1, max: 60 });
const username = v.str({ min: 3, max: 30, pattern: /^[A-Za-z0-9._-]+$/ });
const password = v.str({ min: 6, max: 100 });
const date = v.str({ min: 10, max: 10, pattern: /^\d{4}-\d{2}-\d{2}$/ });

async function saveText(ctx, defaultName, text) {
  if (!ctx.dialog) throw new AppError('INTERNAL', 'error.internal');
  const r = await ctx.dialog.showSaveDialog({ defaultPath: defaultName });
  if (r.canceled || !r.filePath) return { saved: false };
  fs.writeFileSync(r.filePath, text, 'utf8');
  return { saved: true };
}

const T_ = 'teacher';
const defs = {
  'auth:status': { validate: v.none(), run: (ctx) => T.status(ctx) },
  'auth:setupFirstTeacher': { validate: v.object({ name, username, password }), run: (ctx, i) => T.setupFirst(ctx, i) },
  'auth:login': { validate: v.object({ username, password: v.str({ min: 1, max: 100 }) }), run: (ctx, i) => T.login(ctx, i) },
  'auth:logout': { validate: v.none(), run: (ctx) => T.logout(ctx) },
  'auth:resetWithRecoveryKey': { validate: v.object({ username, recoveryKey: v.str({ min: 10, max: 40 }), newPassword: password }), run: (ctx, i) => T.resetWithRecoveryKey(ctx, i) },
  'auth:changePassword': { auth: T_, validate: v.object({ oldPassword: v.str({ min: 1, max: 100 }), newPassword: password }), run: (ctx, i) => T.changePassword(ctx, i) },
  'auth:addAdmin': { auth: 'admin', validate: v.object({ name, username, password }), run: (ctx, i) => ({ recoveryKey: T.createTeacher(ctx, { ...i, role: 'admin' }).recoveryKey }) },

  'teacher:listSections': { auth: T_, validate: v.none(), run: (ctx) => ({ sections: T.sectionsOverview(ctx.db), classes: students.listClasses(ctx.db) }) },
  'teacher:createSection': { auth: T_, validate: v.object({ classLevelId: v.slug(), name: v.str({ min: 1, max: 4, pattern: /^[A-Za-z0-9]+$/ }) }), run: (ctx, i) => T.createSection(ctx, i) },
  'teacher:listStudents': { auth: T_, validate: v.object({ sectionId: id, search: v.optional(v.str({ max: 40 })), includeArchived: v.optional(v.bool()) }), run: (ctx, i) => T.listStudents(ctx.db, i) },
  'teacher:addStudent': { auth: T_, validate: v.object({ sectionId: id, displayName: v.str({ min: 1, max: 40 }), rollNumber: v.str({ min: 1, max: 12 }) }), run: (ctx, i) => T.addStudent(ctx, i) },
  'teacher:updateStudent': { auth: T_, validate: v.object({ id, displayName: v.optional(v.str({ min: 1, max: 40 })), rollNumber: v.optional(v.str({ min: 1, max: 12 })), status: v.optional(v.oneOf(['active', 'archived', 'transferred'])) }), run: (ctx, i) => T.updateStudent(ctx, i) },
  'teacher:resetPin': { auth: T_, validate: v.object({ id }), run: (ctx, i) => { students.resetPin(ctx.db, i.id); return {}; } },
  'teacher:importCsv': { auth: T_, validate: v.object({ sectionId: id, csvText: v.str({ min: 1, max: 500000 }), dryRun: v.bool() }), run: (ctx, i) => T.importCsv(ctx, i) },
  'teacher:sectionResults': { auth: T_, validate: v.object({ sectionId: id }), run: (ctx, i) => T.sectionResults(ctx.db, i.sectionId) },
  'teacher:studentResults': { auth: T_, validate: v.object({ studentId: id }), run: (ctx, i) => T.studentResults(ctx.db, i.studentId) },
  'teacher:reteach': { auth: T_, validate: v.object({ sectionId: id }), run: (ctx, i) => T.reteach(ctx.db, i.sectionId) },
  'teacher:moduleTitles': {
    auth: T_, validate: v.none(),
    run: (ctx) => Object.fromEntries(ctx.db.prepare("SELECT id FROM modules WHERE status != 'retired'").all().map((r) => { const m = content.readModule(ctx.db, ctx.contentRoots, r.id); return [r.id, m ? m.title : { hi: r.id, en: r.id }]; })),
  },
  'teacher:habitReport': { auth: T_, validate: v.object({ sectionId: id }), run: (ctx, i) => T.habitReport(ctx.db, i.sectionId) },
  'teacher:logClassHabit': { auth: T_, validate: v.object({ sectionId: id, habitId: v.slug(), date, done: v.bool() }), run: (ctx, i) => T.logClassHabit(ctx, i) },
  'teacher:exportResults': { auth: T_, validate: v.object({ sectionId: id }), run: (ctx, i) => saveText(ctx, 'results.csv', T.resultsCsv(ctx.db, i.sectionId)) },

  'backup:create': {
    auth: T_, validate: v.none(),
    run: async (ctx) => {
      const r = await ctx.dialog.showSaveDialog({ defaultPath: `hygiene-backup-${new Date().toISOString().slice(0, 10)}.db` });
      if (r.canceled || !r.filePath) return { saved: false };
      const meta = await backup.manualBackup({ db: ctx.db, destFile: r.filePath, version: ctx.appVersion, deviceId: ctx.deviceId });
      ctx.db.prepare("INSERT INTO backups_log (id, created_at, kind, path, size_bytes, status) VALUES (?, ?, 'manual', ?, ?, 'ok')").run(require('node:crypto').randomUUID(), meta.createdAt, r.filePath, fs.statSync(r.filePath).size);
      return { saved: true, counts: meta.counts };
    },
  },
  'backup:list': { auth: T_, validate: v.none(), run: (ctx) => ctx.db.prepare("SELECT created_at AS createdAt, kind, size_bytes AS sizeBytes, status FROM backups_log WHERE status = 'ok' ORDER BY created_at DESC LIMIT 20").all() },
  'backup:restore': {
    auth: 'admin', validate: v.none(),
    run: async (ctx) => {
      const r = await ctx.dialog.showOpenDialog({ properties: ['openFile'] });
      if (r.canceled || !r.filePaths[0]) return { restored: false };
      try { backup.stageRestore({ file: r.filePaths[0], dataDir: ctx.paths.dataDir }); }
      catch (e) { throw new AppError('CONTENT_INVALID', `backup.${e.code || 'invalid'}`); }
      ctx.relaunch && setTimeout(ctx.relaunch, 300);
      return { restored: true };
    },
  },
};
module.exports = { defs };
