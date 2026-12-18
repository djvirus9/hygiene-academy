'use strict';
const fs = require('node:fs');
const path = require('node:path');

/** Size-rotating file logger: app.log, app.1.log ... app.(N-1).log */
function createLogger({ dir, maxBytes = 1024 * 1024, maxFiles = 5, echo = false }) {
  fs.mkdirSync(dir, { recursive: true });
  const base = path.join(dir, 'app.log');
  const name = (i) => (i === 0 ? base : path.join(dir, `app.${i}.log`));

  function rotate() {
    const last = name(maxFiles - 1);
    if (fs.existsSync(last)) fs.unlinkSync(last);
    for (let i = maxFiles - 2; i >= 0; i--) {
      if (fs.existsSync(name(i))) fs.renameSync(name(i), name(i + 1));
    }
  }

  function write(level, msg, extra) {
    let line = `${new Date().toISOString()} ${level.toUpperCase()} ${msg}`;
    if (extra !== undefined) {
      line += ' ' + (extra instanceof Error ? extra.stack || extra.message : safeJson(extra));
    }
    line += '\n';
    try {
      const size = fs.existsSync(base) ? fs.statSync(base).size : 0;
      if (size + Buffer.byteLength(line) > maxBytes) rotate();
      fs.appendFileSync(base, line);
    } catch (_) { /* logging must never crash the app */ }
    if (echo) process.stderr.write(line);
  }

  return {
    info: (m, e) => write('info', m, e),
    warn: (m, e) => write('warn', m, e),
    error: (m, e) => write('error', m, e),
  };
}

function safeJson(v) {
  try { return JSON.stringify(v); } catch (_) { return String(v); }
}

module.exports = { createLogger };
