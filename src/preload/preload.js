'use strict';
const { contextBridge, ipcRenderer } = require('electron');

// Explicit methods only. No generic invoke helper is exposed.
const call = (channel) => (input) => ipcRenderer.invoke(channel, input);
const ns = (prefix, names) => Object.freeze(Object.fromEntries(names.map((n) => [n, call(`${prefix}:${n}`)])));

contextBridge.exposeInMainWorld('api', Object.freeze({
  app: ns('app', ['getInfo', 'getSettings', 'setSetting']),
  content: ns('content', ['listModules', 'getModule', 'getGame']),
  students: ns('students', ['listClasses', 'listSections', 'listRollNumbers', 'enter', 'verifyPin', 'setPin', 'selfRegister', 'getProfile', 'updatePreferences', 'leave']),
  learning: ns('learning', ['startAttempt', 'submitAnswer', 'finishAttempt', 'getProgress', 'getBadges', 'getGarden', 'listHabits', 'logHabit', 'markItem', 'saveVideoPosition', 'getVideoPosition']),
  auth: ns('auth', ['status', 'setupFirstTeacher', 'login', 'logout', 'resetWithRecoveryKey', 'changePassword', 'addAdmin']),
  teacher: ns('teacher', ['listSections', 'createSection', 'listStudents', 'addStudent', 'updateStudent', 'resetPin', 'importCsv', 'sectionResults', 'studentResults', 'reteach', 'moduleTitles', 'habitReport', 'logClassHabit', 'exportResults']),
  backup: ns('backup', ['create', 'list', 'restore']),
}));
