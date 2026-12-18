'use strict';
const v = require('../../shared/validators');
const l = require('../services/learning');

const id = v.str({ min: 1, max: 120 });
const defs = {
  'learning:startAttempt': { validate: v.object({ moduleId: v.slug(), kind: v.optional(v.oneOf(['quiz', 'pre', 'post', 'game'])) }), run: (ctx, i) => l.startAttempt(ctx, i) },
  'learning:submitAnswer': {
    validate: v.object({
      attemptId: id, questionId: id, timeMs: v.optional(v.int({ min: 0, max: 3600000 })),
      response: v.object({ optionIds: v.optional(v.array(id, { min: 1, max: 12 })), order: v.optional(v.array(id, { min: 1, max: 12 })) }),
    }),
    run: (ctx, i) => l.submitAnswer(ctx, i),
  },
  'learning:finishAttempt': { validate: v.object({ attemptId: id }), run: (ctx, i) => l.finishAttempt(ctx, i) },
  'learning:getProgress': { validate: v.none(), run: (ctx) => l.getProgress(ctx) },
  'learning:getBadges': { validate: v.none(), run: (ctx) => l.getBadges(ctx) },
  'learning:getGarden': { validate: v.none(), run: (ctx) => l.getGarden(ctx) },
  'learning:listHabits': { validate: v.none(), run: (ctx) => l.listHabits(ctx) },
  'learning:logHabit': { validate: v.object({ habitId: v.slug(), done: v.bool() }), run: (ctx, i) => l.logHabit(ctx, i) },
  'learning:markItem': { validate: v.object({ moduleId: v.slug(), itemType: v.oneOf(['video', 'reading', 'game', 'activity', 'habit']) }), run: (ctx, i) => l.markItem(ctx, i) },
  'learning:saveVideoPosition': { validate: v.object({ moduleId: v.slug(), seconds: v.int({ min: 0, max: 36000 }) }), run: (ctx, i) => l.saveVideoPosition(ctx, i) },
  'learning:assessmentStatus': { validate: v.object({ moduleId: v.slug() }), run: (ctx, i) => l.assessmentStatus(ctx, i) },
  'learning:getVideoPosition': { validate: v.object({ moduleId: v.slug() }), run: (ctx, i) => l.getVideoPosition(ctx, i) },
};
module.exports = { defs };
