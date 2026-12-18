import { setLocale, applyStatic } from './i18n.js';
import { go, define, onRendered } from './router.js';
import * as state from './state.js';
import { audio } from './audio.js';
import { renderTopbar } from './ui.js';
import { splash } from './views/splash.js';
import { gateway, classPicker, sectionPicker, rollPicker, pinEntry, newStudent, exitSession } from './views/entry.js';
import { dashboard, garden, badges } from './views/dashboard.js';
import { mission, reading, video, habit } from './views/mission.js';
import { quiz, result } from './views/quiz.js';
import { game } from './views/game.js';
import { settings, setPin } from './views/settings.js';
import { tLessons, tModuleEdit, tQuestions, tQuestionForm, tPreview, tExchange, tAssessment, tYear, tSettings } from './views/teacher2.js';
import { teacherEntry, recoveryKey, recover, tHome, tStudents, tResults, tStudent, certificate, tReteach, tHabits, tBackup } from './views/teacher.js';

const STUDENT_ROUTES = new Set(['dashboard', 'mission', 'reading', 'video', 'quiz', 'result', 'game', 'habit', 'garden', 'badges', 'settings', 'setPin']);
let idleTimer = null;

function resetIdle() {
  clearTimeout(idleTimer);
  const secs = Number(state.get().settings.inactivity_timeout_sec) || 120;
  idleTimer = setTimeout(() => {
    const v = document.querySelector('video');
    if (v && !v.paused) { resetIdle(); return; }
    if (state.get().student) go('exit');
  }, secs * 1000);
}

async function boot() {
  let loaded = {};
  if (window.api) {
    const r = await window.api.app.getSettings();
    if (r.ok) loaded = r.data;
  }
  state.set({ settings: loaded });
  setLocale(loaded.default_locale || 'hi');
  applyStatic();
  audio.setMuted(loaded.narration_default === 'off');
  const routes = { splash, gateway, classPicker, sectionPicker, rollPicker, pinEntry, newStudent, exit: exitSession, dashboard, garden, badges, mission, reading, video, habit, quiz, result, game, settings, setPin, teacherEntry, recoveryKey, tRecover: recover, tHome, tStudents, tResults, tStudent, certificate, tReteach, tHabits, tBackup, tLessons, tModuleEdit, tQuestions, tQuestionForm, tPreview, tExchange, tAssessment, tYear, tSettings };
  for (const [name, fn] of Object.entries(routes)) define(name, fn);
  onRendered((name) => {
    renderTopbar();
    if (STUDENT_ROUTES.has(name) && state.get().student) resetIdle(); else clearTimeout(idleTimer);
  });
  for (const ev of ['pointerdown', 'keydown']) window.addEventListener(ev, () => { if (state.get().student) resetIdle(); }, true);
  await go('splash');
}

boot();
