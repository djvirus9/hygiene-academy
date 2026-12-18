'use strict';
const crypto = require('node:crypto');

/** Append one row to the append-only activity_events table. */
function record(ctx, type, payload, { studentId, teacherId } = {}) {
  ctx.db.prepare(
    'INSERT INTO activity_events (id, student_id, teacher_id, type, payload_json, occurred_at, device_id) VALUES (?, ?, ?, ?, ?, ?, ?)'
  ).run(crypto.randomUUID(), studentId ?? null, teacherId ?? null, type, payload === undefined ? null : JSON.stringify(payload), new Date().toISOString(), ctx.deviceId);
}

module.exports = { record };
