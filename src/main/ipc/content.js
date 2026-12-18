'use strict';
const v = require('../../shared/validators');
const { AppError } = require('../../shared/result');
const content = require('../services/content');
const learning = require('../services/learning');

const defs = {
  'content:listModules': {
    validate: v.object({ classLevelId: v.slug() }),
    run: (ctx, { classLevelId }) => {
      const rows = ctx.db.prepare("SELECT id, family, sort_order AS sortOrder FROM modules WHERE class_level_id = ? AND status IN ('published'" + (ctx.showDrafts ? ",'draft'" : '') + ') ORDER BY sort_order').all(classLevelId);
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
