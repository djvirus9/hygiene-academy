'use strict';
const fs = require('node:fs');
const path = require('node:path');

const MIME = {
  '.svg': 'image/svg+xml', '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg',
  '.mp3': 'audio/mpeg', '.mp4': 'video/mp4', '.vtt': 'text/vtt', '.json': 'application/json',
};

/**
 * Resolve a request path inside one of the allowed roots. Returns an absolute path or null.
 * Rejects traversal, absolute paths, NUL bytes and symlinks escaping the root.
 */
function resolveInRoots(relPath, roots) {
  if (typeof relPath !== 'string' || relPath.includes('\0')) return null;
  let decoded;
  try { decoded = decodeURIComponent(relPath); } catch (_) { return null; }
  decoded = decoded.replace(/\\/g, '/').replace(/^\/+/, '');
  if (!decoded || decoded.split('/').some((s) => s === '..')) return null;
  for (const root of roots) {
    const rootReal = safeReal(root);
    if (!rootReal) continue;
    const candidate = path.resolve(rootReal, decoded);
    if (!candidate.startsWith(rootReal + path.sep)) continue;
    const real = safeReal(candidate);
    if (real && real.startsWith(rootReal + path.sep) && fs.statSync(real).isFile()) return real;
  }
  return null;
}

function safeReal(p) {
  try { return fs.realpathSync(p); } catch (_) { return null; }
}

/** Register app-media://content/<path>. Call before app ready for the scheme, after ready for the handler. */
function registerScheme(protocol) {
  protocol.registerSchemesAsPrivileged([
    { scheme: 'app-media', privileges: { standard: true, secure: true, stream: true, supportFetchAPI: true } },
  ]);
}

function registerHandler({ protocol, net, roots, logger }) {
  protocol.handle('app-media', (request) => {
    const url = new URL(request.url);
    const file = resolveInRoots(url.pathname, roots);
    if (!file) {
      logger && logger.warn('app-media rejected', request.url);
      return new Response('Not found', { status: 404 });
    }
    return net.fetch(require('node:url').pathToFileURL(file).toString(), {
      headers: request.headers, method: request.method,
    }).then((res) => {
      const type = MIME[path.extname(file).toLowerCase()];
      if (!type) return res;
      const headers = new Headers(res.headers);
      headers.set('content-type', type);
      return new Response(res.body, { status: res.status, headers });
    });
  });
}

module.exports = { resolveInRoots, registerScheme, registerHandler };
