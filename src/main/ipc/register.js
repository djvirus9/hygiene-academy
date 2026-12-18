'use strict';
const { ok, err, toEnvelope, AppError } = require('../../shared/result');

/**
 * Wrap a handler with sender check, input validation and the result envelope.
 * `defs` is a map: channel -> { validate, run(ctx, input) }.
 * Only channels in `defs` are registered, so nothing else is reachable from the renderer.
 */
const TEACHER_IDLE_MS = 15 * 60 * 1000;
/** Teacher sessions live in main memory only. Expires after inactivity. */
function requireTeacher(ctx, level) {
  const t = ctx.session && ctx.session.teacher;
  const now = Date.now();
  if (!t || now - t.lastActive > (ctx.teacherIdleMs || TEACHER_IDLE_MS)) {
    if (ctx.session) ctx.session.teacher = null;
    throw new AppError('UNAUTHORIZED', 'error.unauthorized');
  }
  if (level === 'admin' && t.role !== 'admin') throw new AppError('FORBIDDEN', 'error.forbidden');
  t.lastActive = now;
}

function makeHandler(def, ctx, logger) {
  return async (event, input) => {
    try {
      if (ctx.checkSender && !ctx.checkSender(event)) return err('FORBIDDEN', 'error.forbidden');
      if (def.auth === 'teacher' || def.auth === 'admin') requireTeacher(ctx, def.auth);
      const v = def.validate(input);
      if (!v.ok) return err('VALIDATION', 'error.validation', v.details);
      return ok(await def.run(ctx, v.value));
    } catch (e) {
      const env = toEnvelope(e);
      if (env.error.code === 'INTERNAL' || env.error.code === 'DB_ERROR') logger && logger.error('ipc handler failed', e);
      return env;
    }
  };
}

function registerAll(ipcMain, defs, ctx, logger) {
  for (const [channel, def] of Object.entries(defs)) {
    if (!/^[a-z]+:[A-Za-z]+$/.test(channel)) throw new Error(`bad channel name ${channel}`);
    ipcMain.handle(channel, makeHandler(def, ctx, logger));
  }
}

module.exports = { registerAll, makeHandler };
