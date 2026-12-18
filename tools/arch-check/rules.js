'use strict';
const fs = require('node:fs');
const path = require('node:path');

const NODE_MODULES_RE = /(?:fs|path|os|child_process|crypto|net|http|https|electron|url|stream|zlib|worker_threads|better-sqlite3)/;

/** Each rule: { id, applies(relPath), test(line) -> message|null } evaluated per source line. */
const rules = [
  {
    id: 'renderer-no-node',
    applies: (f) => f.startsWith('src/renderer/') && /\.(js|html)$/.test(f),
    test: (l) =>
      (/\brequire\s*\(/.test(l) && 'require() in renderer') ||
      (new RegExp(`from\\s+['"](?:node:)?${NODE_MODULES_RE.source}['"]`).test(l) && 'Node/Electron import in renderer') ||
      (/\bprocess\.(env|versions|platform)/.test(l) && 'process access in renderer') || null,
  },
  {
    id: 'no-node-integration',
    applies: (f) => /^(src|tools)\//.test(f) && f.endsWith('.js') && !f.startsWith('tools/arch-check/'),
    test: (l) => (/nodeIntegration\s*:\s*true/.test(l) && 'nodeIntegration:true') ||
      (/contextIsolation\s*:\s*false/.test(l) && 'contextIsolation:false') ||
      (/sandbox\s*:\s*false/.test(l) && 'sandbox:false') || null,
  },
  {
    id: 'no-machine-paths',
    applies: (f) => /^(src|tools)\//.test(f) && /\.(js|json|html|css)$/.test(f) && !f.startsWith('tools/arch-check/'),
    test: (l) => (/(['"`])(?:\/Users\/|\/home\/[a-z]|[A-Z]:\\\\|[A-Z]:\\)/.test(l) && 'hard-coded machine path') || null,
  },
  {
    id: 'no-pixel-layout-in-js',
    applies: (f) => f.startsWith('src/renderer/js/') && f.endsWith('.js'),
    test: (l) => (/\.style\.(left|top|right|bottom|width|height)\s*=\s*[^;]*px/.test(l) && 'pixel layout set in JS') || null,
  },
  {
    id: 'no-text-in-js',
    applies: (f) => /^src\/.*\.js$/.test(f),
    test: (l) => (/[\u0900-\u097F]/.test(l.replace(/\/\/.*$/, '')) && 'Devanagari text in JS (use i18n/content files)') || null,
  },
  {
    id: 'no-network',
    applies: (f) => f.startsWith('src/') && f.endsWith('.js'),
    test: (l) => {
      const code = l.replace(/\/\/.*$/, '');
      return ((/\brequire\(['"](?:node:)?https?['"]\)/.test(code) || /\bfrom\s+['"](?:node:)?https?['"]/.test(code)) && 'http/https module in core code') ||
        (/\bfetch\(\s*['"`]https?:/.test(code) && 'remote fetch in core code') ||
        (/\bnet\.request\(|\bnet\.connect\(/.test(code) && 'network call in core code') || null;
    },
  },
  {
    id: 'single-asset-loader',
    applies: (f) => f.startsWith('src/renderer/js/') && f.endsWith('.js') && !f.endsWith('/audio.js'),
    test: (l) => (/new Audio\(/.test(l) && 'audio element created outside audio.js') || null,
  },
];

function walk(dir, root, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (['node_modules', 'dist', 'data', '.git'].includes(e.name)) continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, root, out);
    else out.push(path.relative(root, p).split(path.sep).join('/'));
  }
  return out;
}

function check(root) {
  const problems = [];
  for (const rel of walk(root, root)) {
    const active = rules.filter((r) => r.applies(rel));
    if (!active.length) continue;
    const lines = fs.readFileSync(path.join(root, rel), 'utf8').split('\n');
    lines.forEach((line, i) => {
      for (const r of active) {
        const msg = r.test(line);
        if (msg) problems.push({ file: rel, line: i + 1, rule: r.id, message: msg });
      }
    });
  }
  return problems;
}

module.exports = { check, rules };
