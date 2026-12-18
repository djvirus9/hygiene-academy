'use strict';
const CODES = ['VALIDATION', 'NOT_FOUND', 'CONFLICT', 'UNAUTHORIZED', 'FORBIDDEN', 'DB_ERROR', 'CONTENT_INVALID', 'INTERNAL'];

const ok = (data) => ({ ok: true, data });
const err = (code, messageKey, details) => {
  if (!CODES.includes(code)) throw new Error(`unknown error code ${code}`);
  return { ok: false, error: { code, messageKey, ...(details !== undefined ? { details } : {}) } };
};

class AppError extends Error {
  constructor(code, messageKey, details) {
    super(messageKey);
    this.code = code;
    this.messageKey = messageKey;
    this.details = details;
  }
}

/** Map any thrown value to an envelope. Raw messages never reach the UI. */
function toEnvelope(e) {
  if (e instanceof AppError) return err(e.code, e.messageKey, e.details);
  if (e && typeof e.code === 'string' && e.code.startsWith('SQLITE_')) return err('DB_ERROR', 'error.db');
  return err('INTERNAL', 'error.internal');
}

module.exports = { CODES, ok, err, AppError, toEnvelope };
