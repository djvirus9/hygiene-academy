'use strict';
const v = require('../../shared/validators');
const s = require('../services/students');

const pin = v.str({ min: 4, max: 40, pattern: /^[a-z0-9-]+$/ });
const defs = {
  'students:listClasses': { validate: v.none(), run: (ctx) => s.listClasses(ctx.db) },
  'students:listSections': { validate: v.object({ classLevelId: v.slug() }), run: (ctx, i) => s.listSections(ctx.db, i.classLevelId) },
  'students:listRollNumbers': { validate: v.object({ sectionId: v.str({ min: 1, max: 80 }) }), run: (ctx, i) => s.listStudents(ctx.db, i.sectionId) },
  'students:enter': { validate: v.object({ sectionId: v.str({ min: 1, max: 80 }), rollNumber: v.str({ min: 1, max: 12 }) }), run: (ctx, i) => s.enter(ctx, i) },
  'students:verifyPin': { validate: v.object({ studentId: v.str({ min: 1, max: 80 }), pin }), run: (ctx, i) => s.verifyPin(ctx, i) },
  'students:setPin': { validate: v.object({ pin }), run: (ctx, i) => s.setPin(ctx, i) },
  'students:selfRegister': { validate: v.object({ sectionId: v.str({ min: 1, max: 80 }), displayName: v.str({ min: 1, max: 40 }) }), run: (ctx, i) => s.selfRegister(ctx, i) },
  'students:getProfile': { validate: v.none(), run: (ctx) => s.profile(ctx.db, s.requireStudent(ctx)) },
  'students:updatePreferences': {
    validate: v.object({ narration: v.optional(v.oneOf(['on', 'off'])), locale: v.optional(v.oneOf(['hi', 'en'])), textSize: v.optional(v.oneOf(['normal', 'large', 'xlarge'])), motion: v.optional(v.oneOf(['normal', 'reduced'])) }),
    run: (ctx, i) => s.updatePreferences(ctx, i),
  },
  'students:leave': { validate: v.none(), run: (ctx) => { s.leave(ctx); return {}; } },
};
module.exports = { defs };
