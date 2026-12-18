'use strict';
const fs = require('node:fs');
const path = require('node:path');
const v = require('../../shared/validators');
const { AppError } = require('../../shared/result');
const T = require('../services/teacher');
const students = require('../services/students');
const content = require('../services/content');
const backup = require('../services/backup');
const authoring = require('../services/authoring');
const ops = require('../services/ops');
const { importPack } = require('../services/pack');
const os = require('node:os');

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
const text = (max = 500) => v.str({ min: 1, max });
const optText = (max = 500) => v.optional(v.str({ max }));
const optionShape = v.object({ textHi: text(300), textEn: optText(300), correct: v.optional(v.bool()) });
const teacherModules = (ctx) => new Set(ctx.db.prepare("SELECT id FROM modules WHERE source = 'teacher'").all().map((r) => r.id));

async function pick(ctx, filters) {
  const r = await ctx.dialog.showOpenDialog({ properties: ['openFile'], filters });
  return r.canceled || !r.filePaths[0] ? null : r.filePaths[0];
}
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

  /* ---- authoring (Phase 4) ---- */
  'teacher:listModules': { auth: T_, validate: v.object({ classLevelId: v.optional(v.slug()) }), run: (ctx, i) => authoring.listModules(ctx, i) },
  'teacher:createModule': { auth: T_, validate: v.object({ classLevelId: v.slug(), family: v.slug(), titleHi: text(120), titleEn: optText(120), descHi: optText(300), descEn: optText(300) }), run: (ctx, i) => authoring.createModule(ctx, i) },
  'teacher:updateModule': { auth: T_, validate: v.object({ id: v.slug(), family: v.optional(v.slug()), titleHi: optText(120), titleEn: optText(120), descHi: optText(300), descEn: optText(300), status: v.optional(v.oneOf(['draft', 'published'])), videoRef: optText(120) }), run: (ctx, i) => authoring.updateModule(ctx, i) },
  'teacher:previewModule': { auth: T_, validate: v.object({ id: v.slug() }), run: (ctx, i) => authoring.previewModule(ctx, i) },
  'teacher:listQuestions': { auth: T_, validate: v.object({ moduleId: v.slug() }), run: (ctx, i) => authoring.listQuestions(ctx, i) },
  'teacher:saveQuestion': {
    auth: T_,
    validate: v.object({
      id: v.optional(id), moduleId: v.slug(), type: v.oneOf(['single', 'truefalse', 'multi', 'sequence', 'image']),
      textHi: text(400), textEn: optText(400), explanationHi: optText(600), explanationEn: optText(600),
      points: v.optional(v.int({ min: 1, max: 100 })), difficulty: v.optional(v.int({ min: 1, max: 3 })),
      imageRef: optText(100), audioRef: optText(100), options: v.array(optionShape, { min: 2, max: 8 }),
    }),
    run: (ctx, i) => authoring.saveQuestion(ctx, i),
  },
  'teacher:duplicateQuestion': { auth: T_, validate: v.object({ id }), run: (ctx, i) => authoring.duplicateQuestion(ctx, i) },
  'teacher:setQuestionStatus': { auth: T_, validate: v.object({ id, status: v.oneOf(['published', 'inactive']) }), run: (ctx, i) => authoring.setQuestionStatus(ctx, i) },
  'teacher:reorderQuestions': { auth: T_, validate: v.object({ moduleId: v.slug(), ids: v.array(id, { min: 1, max: 200 }) }), run: (ctx, i) => authoring.reorderQuestions(ctx, i) },
  'teacher:importMedia': { auth: T_, validate: v.object({ kind: v.oneOf(['image', 'audio', 'video']) }), run: (ctx, i) => authoring.importMedia(ctx, i) },
  'teacher:exportPack': {
    auth: T_, validate: v.object({ moduleIds: v.array(v.slug(), { min: 1, max: 50 }) }),
    run: async (ctx, i) => {
      const r = await ctx.dialog.showSaveDialog({ defaultPath: 'my-lessons.zip' });
      if (r.canceled || !r.filePath) return { saved: false };
      authoring.exportPackFile(ctx, { moduleIds: i.moduleIds, outFile: r.filePath });
      return { saved: true };
    },
  },

  /* ---- content packs (Phase 5) ---- */
  'packs:preview': {
    auth: T_, validate: v.none(),
    run: async (ctx) => {
      const file = await pick(ctx, [{ name: 'Pack', extensions: ['zip'] }]);
      if (!file) return { chosen: false };
      const summary = importPack({ zipFile: file, targetRoot: ctx.paths.userContentDir, appVersion: ctx.appVersion, existingTeacherModuleIds: teacherModules(ctx), dryRun: true });
      ctx.session.pendingPack = file;
      return { chosen: true, ...summary };
    },
  },
  'packs:apply': {
    auth: T_, validate: v.none(),
    run: (ctx) => {
      if (!ctx.session.pendingPack) throw new AppError('CONFLICT', 'pack.nothingPending');
      const file = ctx.session.pendingPack; ctx.session.pendingPack = null;
      const summary = importPack({ zipFile: file, targetRoot: ctx.paths.userContentDir, appVersion: ctx.appVersion, existingTeacherModuleIds: teacherModules(ctx) });
      authoring.reindex(ctx);
      return summary;
    },
  },

  /* ---- results pack (student PC -> teacher PC) ---- */
  'results:export': {
    auth: T_, validate: v.none(),
    run: async (ctx) => {
      const r = await ctx.dialog.showSaveDialog({ defaultPath: `results-${new Date().toISOString().slice(0, 10)}.harp` });
      if (r.canceled || !r.filePath) return { saved: false };
      fs.writeFileSync(r.filePath, ops.exportResults(ctx));
      return { saved: true };
    },
  },
  'results:preview': {
    auth: T_, validate: v.none(),
    run: async (ctx) => {
      const file = await pick(ctx, [{ name: 'Results pack', extensions: ['harp'] }]);
      if (!file) return { chosen: false };
      const r = ops.importResults(ctx, fs.readFileSync(file), { dryRun: true });
      ctx.session.pendingResults = file;
      return { chosen: true, ...r };
    },
  },
  'results:apply': {
    auth: T_, validate: v.none(),
    run: (ctx) => {
      if (!ctx.session.pendingResults) throw new AppError('CONFLICT', 'pack.nothingPending');
      const file = ctx.session.pendingResults; ctx.session.pendingResults = null;
      return ops.importResults(ctx, fs.readFileSync(file));
    },
  },

  'year:rollover': { auth: 'admin', validate: v.object({ label: v.str({ min: 4, max: 20 }), dryRun: v.bool() }), run: (ctx, i) => ops.rollover(ctx, i) },
  'teacher:setAssessment': { auth: T_, validate: v.object({ moduleId: v.slug(), on: v.bool() }), run: (ctx, i) => ops.setAssessment(ctx, i) },
  'teacher:assessmentReport': { auth: T_, validate: v.object({ sectionId: id }), run: (ctx, i) => ops.assessmentReport(ctx.db, i.sectionId) },
  'teacher:getDeviceSettings': { auth: T_, validate: v.none(), run: (ctx) => Object.fromEntries(Object.keys(ops.DEVICE_SETTINGS).map((k) => [k, students.getSetting(ctx.db, k, '')])) },
  'teacher:setDeviceSetting': { auth: 'admin', validate: v.object({ key: v.str({ min: 1, max: 40 }), value: v.str({ max: 60 }) }), run: (ctx, i) => ops.setDeviceSetting(ctx, i) },
  'teacher:quitApp': { auth: T_, validate: v.none(), run: (ctx) => { ctx.quit && setTimeout(ctx.quit, 200); return {}; } },
  'teacher:savePdf': {
    auth: T_, validate: v.object({ name: v.str({ min: 1, max: 40, pattern: /^[A-Za-z0-9._-]+$/ }) }),
    run: async (ctx, i) => {
      const r = await ctx.dialog.showSaveDialog({ defaultPath: `${i.name}.pdf` });
      if (r.canceled || !r.filePath) return { saved: false };
      const pdf = await ctx.printToPdf();
      fs.writeFileSync(r.filePath, pdf);
      return { saved: true };
    },
  },

  'backup:create': {
    auth: T_, validate: v.object({ password: v.optional(v.str({ min: 6, max: 100 })) }),
    run: async (ctx, input) => {
      const r = await ctx.dialog.showSaveDialog({ defaultPath: `hygiene-backup-${new Date().toISOString().slice(0, 10)}.db` });
      if (r.canceled || !r.filePath) return { saved: false };
      const meta = await backup.manualBackup({ db: ctx.db, destFile: r.filePath, version: ctx.appVersion, deviceId: ctx.deviceId, password: input && input.password });
      ctx.db.prepare("INSERT INTO backups_log (id, created_at, kind, path, size_bytes, status) VALUES (?, ?, 'manual', ?, ?, 'ok')").run(require('node:crypto').randomUUID(), meta.createdAt, r.filePath, fs.statSync(r.filePath).size);
      return { saved: true, counts: meta.counts };
    },
  },
  'backup:list': { auth: T_, validate: v.none(), run: (ctx) => ctx.db.prepare("SELECT created_at AS createdAt, kind, size_bytes AS sizeBytes, status FROM backups_log WHERE status = 'ok' ORDER BY created_at DESC LIMIT 20").all() },
  'backup:restore': {
    auth: 'admin', validate: v.object({ password: v.optional(v.str({ min: 1, max: 100 })) }),
    run: async (ctx, input) => {
      const r = await ctx.dialog.showOpenDialog({ properties: ['openFile'] });
      if (r.canceled || !r.filePaths[0]) return { restored: false };
      try { backup.stageRestore({ file: r.filePaths[0], dataDir: ctx.paths.dataDir, password: input && input.password }); }
      catch (e) { throw new AppError('CONTENT_INVALID', `backup.${e.code || 'invalid'}`); }
      ctx.relaunch && setTimeout(ctx.relaunch, 300);
      return { restored: true };
    },
  },
};
module.exports = { defs };
