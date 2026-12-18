'use strict';
const v = require('../../shared/validators');
const { AppError } = require('../../shared/result');
const content = require('../services/content');
const learning = require('../services/learning');

function readGame(ctx, gameId) {
  const fs = require('node:fs');
  const path = require('node:path');
  for (const root of ctx.contentRoots.slice().reverse()) {
    const f = path.join(root, 'games', `${gameId}.json`);
    if (fs.existsSync(f)) return JSON.parse(fs.readFileSync(f, 'utf8'));
  }
  throw new AppError('NOT_FOUND', 'error.notFound');
}

const defs = {
  'content:getGame': {
    validate: v.object({ gameId: v.slug() }),
    run: (ctx, { gameId }) => {
      const g = readGame(ctx, gameId);
      // Shuffle server-side so the renderer never receives the answer order first.
      const steps = g.steps.map((s) => ({ id: s.id, text: s.text, order: s.order })).sort(() => Math.random() - 0.5);
      return { id: g.id, type: g.type, title: g.title, prompt: g.prompt, steps };
    },
  },
  'content:listModules': {
    validate: v.object({ classLevelId: v.slug() }),
    run: (ctx, { classLevelId }) => {
      const rows = ctx.db.prepare("SELECT id, family, status, source, sort_order AS sortOrder FROM modules WHERE class_level_id = ? AND status IN ('published','draft') ORDER BY sort_order").all(classLevelId).filter((r) => learning.isVisible(ctx, r));
      return rows.map((r) => { const m = content.readModule(ctx.db, ctx.contentRoots, r.id); return m && { id: m.id, family: m.family, order: m.order, title: m.title, description: m.description, thumbnail: m.thumbnail }; }).filter(Boolean);
    },
  },
  'content:getModule': {
    validate: v.object({ id: v.slug() }),
    run: (ctx, { id }) => {
      learning.moduleRow(ctx, id);
      const m = content.readModule(ctx.db, ctx.contentRoots, id);
      if (!m) throw new AppError('NOT_FOUND', 'error.notFound');
      return m;
    },
  },
};
module.exports = { defs };
