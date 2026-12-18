import { h, clear } from '../dom.js';
import { t, pick, num } from '../i18n.js';
import { go } from '../router.js';
import { api } from '../api.js';
import * as state from '../state.js';
import { guarded, errorCard, setBand, applyPrefs, drawChart } from '../ui.js';

const today = () => new Date().toISOString().slice(0, 10);
const field = (id, labelKey, attrs = {}) => h('div', { class: 'field' }, h('label', { for: id }, t(labelKey)), h('input', { id, ...attrs }));
const val = (id) => document.getElementById(id).value;
const tBack = () => h('button', { class: 'btn hide-print', type: 'button', onClick: () => go('tHome') }, '← ', t('common.back'));
const msgBox = () => h('p', { role: 'alert', 'aria-live': 'polite', class: 'error-text' });
const fail = (box) => (e) => { box.textContent = t(e.messageKey || 'error.internal', e.details); };

export function teacherEntry() {
  setBand('C'); applyPrefs({}, state.get().settings);
  return h('section', { class: 'stack' }, guarded(async () => {
    const st = await api.auth.status();
    if (st.loggedIn) { go('tHome'); return h('div'); }
    return st.needsSetup ? setupForm() : loginForm();
  }), h('button', { class: 'btn ghost', type: 'button', onClick: () => go('gateway') }, '← ', t('common.back')));
}

function setupForm() {
  const msg = msgBox();
  return h('div', { class: 'stack' }, h('h1', {}, t('teacher.setupTitle')), h('p', {}, t('teacher.setupHelp')),
    field('su-name', 'teacher.name', { maxlength: '60', autocomplete: 'off' }), field('su-user', 'teacher.username', { maxlength: '30', autocomplete: 'off' }),
    field('su-pass', 'teacher.password', { type: 'password', maxlength: '100', autocomplete: 'new-password' }), msg,
    h('button', { class: 'btn primary', type: 'button', onClick: async () => {
      try { const r = await api.auth.setupFirstTeacher({ name: val('su-name'), username: val('su-user'), password: val('su-pass') }); go('recoveryKey', { key: r.recoveryKey, next: 'tHome' }); }
      catch (e) { fail(msg)(e); }
    } }, t('common.save')));
}

function loginForm() {
  const msg = msgBox();
  const submit = async () => {
    try { await api.auth.login({ username: val('li-user'), password: val('li-pass') }); go('tHome'); } catch (e) { fail(msg)(e); }
  };
  return h('div', { class: 'stack' }, h('h1', {}, t('teacher.loginTitle')),
    field('li-user', 'teacher.username', { autocomplete: 'username' }), field('li-pass', 'teacher.password', { type: 'password', autocomplete: 'current-password', onKeydown: (e) => { if (e.key === 'Enter') submit(); } }), msg,
    h('div', { class: 'row' }, h('button', { class: 'btn primary', type: 'button', onClick: submit }, t('teacher.login')),
      h('button', { class: 'btn ghost', type: 'button', onClick: () => go('tRecover') }, t('teacher.forgot'))));
}

export function recoveryKey({ key, next }) {
  return h('section', { class: 'stack' }, h('h1', {}, t('teacher.recoveryTitle')), h('p', {}, t('teacher.recoveryHelp')),
    h('div', { class: 'card center' }, h('p', { style: { fontFamily: 'monospace', fontSize: 'var(--fs-h1)', letterSpacing: '0.1em' } }, key)),
    h('div', { class: 'row hide-print' }, h('button', { class: 'btn', type: 'button', onClick: () => window.print() }, t('teacher.print')),
      h('button', { class: 'btn primary', type: 'button', onClick: () => go(next) }, t('teacher.savedKey'))));
}

export function recover() {
  const msg = msgBox();
  return h('section', { class: 'stack' }, h('h1', {}, t('teacher.recoverTitle')),
    field('rc-user', 'teacher.username'), field('rc-key', 'teacher.recoveryKey', { autocomplete: 'off' }),
    field('rc-pass', 'teacher.newPassword', { type: 'password', autocomplete: 'new-password' }), msg,
    h('div', { class: 'row' }, h('button', { class: 'btn primary', type: 'button', onClick: async () => {
      try { const r = await api.auth.resetWithRecoveryKey({ username: val('rc-user'), recoveryKey: val('rc-key'), newPassword: val('rc-pass') }); go('recoveryKey', { key: r.recoveryKey, next: 'teacherEntry' }); }
      catch (e) { fail(msg)(e); }
    } }, t('common.save')), h('button', { class: 'btn', type: 'button', onClick: () => go('teacherEntry') }, t('common.back'))));
}

export function tHome() {
  setBand('C');
  const card = (route, key) => h('button', { class: 'card clickable tile', type: 'button', onClick: () => go(route) }, t(key));
  return h('section', { class: 'stack' }, h('h1', {}, t('teacher.home')),
    h('div', { class: 'grid' }, card('tStudents', 'teacher.students'), card('tResults', 'teacher.results'), card('tReteach', 'teacher.reteach'), card('tHabits', 'teacher.habits'),
      card('tAssessment', 'teacher.assessment'), card('tLessons', 'teacher.lessons'), card('tExchange', 'teacher.exchange'), card('tBackup', 'teacher.backup'), card('tYear', 'teacher.year'), card('tSettings', 'teacher.settings')),
    h('button', { class: 'btn', type: 'button', onClick: async () => { await api.auth.logout(); go('gateway'); } }, t('teacher.logout')));
}

/** Loads sections and returns a select plus the current value accessor. */
async function sectionPicker(onChange) {
  const { sections, classes } = await api.teacher.listSections();
  const sel = h('select', { id: 'sec', 'aria-label': t('teacher.section') }, sections.map((s) => h('option', { value: s.id }, `${t(`class.${s.classLevelId}`)} ${s.name} (${num(s.students)})`)));
  if (state.get().tSection && sections.some((s) => s.id === state.get().tSection)) sel.value = state.get().tSection;
  sel.addEventListener('change', () => { state.set({ tSection: sel.value }); onChange(sel.value); });
  if (sel.value) state.set({ tSection: sel.value });
  return { sel, sections, classes, value: () => sel.value };
}

const wrapGuard = (fn) => h('section', { class: 'stack' }, guarded(fn));

export function tStudents() {
  return wrapGuard(async () => {
    const body = h('div', { class: 'stack' });
    const sp = await sectionPicker(() => draw());
    const msg = msgBox();
    const info = h('p', { role: 'status', 'aria-live': 'polite' });
    const classSel = h('select', { id: 'nc', 'aria-label': t('teacher.class') }, sp.classes.map((c) => h('option', { value: c.id }, t(`class.${c.id}`))));
    const draw = async () => {
      clear(body);
      if (!sp.value()) { body.append(h('p', {}, t('teacher.noSections'))); return; }
      const list = await api.teacher.listStudents({ sectionId: sp.value(), includeArchived: false });
      const rows = list.map((s) => h('tr', {}, h('td', {}, s.rollNumber), h('td', {}, s.displayName), h('td', {}, num(s.totalPoints)),
        h('td', {}, h('div', { class: 'row' },
          s.hasPin ? h('button', { class: 'btn', type: 'button', onClick: async () => { await api.teacher.resetPin({ id: s.id }); draw(); } }, t('teacher.resetPin')) : null,
          h('button', { class: 'btn', type: 'button', onClick: (e) => {
            const cell = e.target.closest('tr').children[1];
            const inp = h('input', { value: s.displayName, maxlength: '40', 'aria-label': t('teacher.newName') });
            clear(cell); cell.append(inp, ' ', h('button', { class: 'btn primary', type: 'button', onClick: async () => { try { await api.teacher.updateStudent({ id: s.id, displayName: inp.value }); draw(); } catch (err) { fail(msg)(err); } } }, t('common.save')));
            inp.focus();
          } }, t('teacher.edit')),
          h('button', { class: 'btn', type: 'button', onClick: async () => { if (window.confirm(t('teacher.confirmArchive', { name: s.displayName }))) { await api.teacher.updateStudent({ id: s.id, status: 'archived' }); draw(); } } }, t('teacher.archive'))))));
      body.append(h('div', { class: 'table-wrap' }, h('table', { class: 'data' },
        h('thead', {}, h('tr', {}, ['teacher.roll', 'teacher.name', 'common.points', ''].map((k) => h('th', { scope: 'col' }, k ? t(k) : '')))), h('tbody', {}, rows))));
      body.append(addForm(), csvBlock());
    };
    const addForm = () => h('div', { class: 'card stack' }, h('h2', {}, t('teacher.addStudent')),
      field('as-roll', 'teacher.roll', { maxlength: '12' }), field('as-name', 'teacher.name', { maxlength: '40' }),
      h('button', { class: 'btn primary', type: 'button', onClick: async () => {
        try { await api.teacher.addStudent({ sectionId: sp.value(), rollNumber: val('as-roll'), displayName: val('as-name') }); draw(); } catch (e) { fail(msg)(e); }
      } }, t('teacher.addStudent')));
    const csvBlock = () => {
      const out = h('div', { class: 'stack', 'aria-live': 'polite' });
      const file = h('input', { type: 'file', accept: '.csv,text/csv', id: 'csvf', 'aria-label': t('teacher.csvFile') });
      let text = '';
      file.addEventListener('change', async () => {
        clear(out);
        const f = file.files[0]; if (!f) return;
        text = await f.text();
        try {
          const r = await api.teacher.importCsv({ sectionId: sp.value(), csvText: text, dryRun: true });
          out.append(h('p', {}, t('teacher.csvReady', { n: num(r.valid), bad: num(r.errors.length) })));
          if (r.errors.length) out.append(h('ul', {}, r.errors.map((e) => h('li', {}, t('teacher.csvLine', { line: num(e.line) }), ' ', t(e.reason)))));
          if (r.valid) out.append(h('button', { class: 'btn primary', type: 'button', onClick: async () => { try { const x = await api.teacher.importCsv({ sectionId: sp.value(), csvText: text, dryRun: false }); info.textContent = t('teacher.csvDone', { n: num(x.imported) }); draw(); } catch (e) { fail(msg)(e); } } }, t('teacher.csvImport')));
        } catch (e) { fail(msg)(e); }
      });
      return h('div', { class: 'card stack' }, h('h2', {}, t('teacher.csvTitle')), h('p', { class: 'muted' }, t('teacher.csvHelp')), file, out);
    };
    const newSec = h('div', { class: 'row' }, h('label', { for: 'nc' }, t('teacher.newSection')), classSel,
      h('input', { id: 'ns', maxlength: '4', size: '4', 'aria-label': t('teacher.sectionName') }),
      h('button', { class: 'btn', type: 'button', onClick: async () => { try { const r = await api.teacher.createSection({ classLevelId: classSel.value, name: val('ns') }); state.set({ tSection: r.id }); go('tStudents'); } catch (e) { fail(msg)(e); } } }, t('teacher.create')));
    await draw();
    return h('div', { class: 'stack' }, h('h1', {}, t('teacher.students')), h('div', { class: 'row' }, h('label', { for: 'sec' }, t('teacher.section')), sp.sel), msg, info, body, newSec, tBack());
  });
}

export function tResults() {
  return wrapGuard(async () => {
    const body = h('div', { class: 'stack' });
    const sp = await sectionPicker(() => draw());
    const msg = msgBox();
    const draw = async () => {
      clear(body);
      if (!sp.value()) return;
      const rows = await api.teacher.sectionResults({ sectionId: sp.value() });
      body.append(h('div', { class: 'table-wrap' }, h('table', { class: 'data' },
        h('thead', {}, h('tr', {}, ['teacher.roll', 'teacher.name', 'teacher.missions', 'teacher.avg', 'common.points', 'teacher.last', ''].map((k) => h('th', { scope: 'col' }, k ? t(k) : '')))),
        h('tbody', {}, rows.map((r) => h('tr', {}, h('td', {}, r.rollNumber), h('td', {}, r.displayName), h('td', {}, `${num(r.completed)} / ${num(r.totalModules)}`),
          h('td', {}, r.avgPercent == null ? '–' : `${num(r.avgPercent)}%`), h('td', {}, num(r.totalPoints)), h('td', {}, r.lastActivityAt ? r.lastActivityAt.slice(0, 10) : '–'),
          h('td', {}, h('button', { class: 'btn', type: 'button', onClick: () => go('tStudent', { student: r }) }, t('teacher.details')))))))));
      body.append(h('div', { class: 'row hide-print' }, h('button', { class: 'btn', type: 'button', onClick: async () => { try { const r = await api.teacher.savePdf({ name: 'class-report' }); msg.textContent = r.saved ? t('teacher.exported') : ''; } catch (e) { fail(msg)(e); } } }, t('teacher.savePdf')), h('button', { class: 'btn', type: 'button', onClick: async () => { try { const r = await api.teacher.exportResults({ sectionId: sp.value() }); msg.textContent = r.saved ? t('teacher.exported') : ''; } catch (e) { fail(msg)(e); } } }, t('teacher.exportCsv'))));
    };
    await draw();
    return h('div', { class: 'stack' }, h('h1', {}, t('teacher.results')), h('div', { class: 'row' }, h('label', { for: 'sec' }, t('teacher.section')), sp.sel), body, msg, tBack());
  });
}

export function tStudent({ student }) {
  return wrapGuard(async () => {
    const titles = await api.teacher.moduleTitles();
    const rows = await api.teacher.studentResults({ studentId: student.id });
    return h('div', { class: 'stack' }, h('h1', {}, student.displayName),
      rows.length ? h('div', { class: 'table-wrap' }, h('table', { class: 'data' }, h('thead', {}, h('tr', {}, ['teacher.mission', 'teacher.status', 'teacher.best', 'teacher.attempts'].map((k) => h('th', { scope: 'col' }, t(k))))),
        h('tbody', {}, rows.map((r) => h('tr', {}, h('td', {}, pick(titles[r.moduleId] || {})), h('td', {}, t(`status.${r.status}`)), h('td', {}, num(r.bestScore)), h('td', {}, num(r.attempts))))))) : h('p', {}, t('teacher.noActivity')),
      h('div', { class: 'row hide-print' }, h('button', { class: 'btn', type: 'button', onClick: () => go('certificate', { student, rows, titles }) }, t('teacher.certificate')),
        h('button', { class: 'btn', type: 'button', onClick: () => go('tResults') }, '← ', t('common.back'))));
  });
}

export function certificate({ student, rows, titles }) {
  const done = rows.filter((r) => r.status === 'completed');
  return h('section', { class: 'stack' }, h('div', { class: 'certificate' },
    h('h1', {}, t('cert.title')), h('p', {}, t('cert.given')), h('h2', {}, student.displayName),
    h('p', {}, t('cert.for')), h('ul', { style: { listStyle: 'none', padding: '0' } }, done.map((r) => h('li', {}, pick(titles[r.moduleId] || {})))),
    h('p', { class: 'muted' }, new Date().toISOString().slice(0, 10))),
    h('div', { class: 'row hide-print' }, h('button', { class: 'btn primary', type: 'button', onClick: () => window.print() }, t('teacher.print')),
      h('button', { class: 'btn', type: 'button', onClick: () => api.teacher.savePdf({ name: 'certificate' }).catch(() => {}) }, t('teacher.savePdf')),
      h('button', { class: 'btn', type: 'button', onClick: () => go('tResults') }, t('common.back'))));
}

export function tReteach() {
  return wrapGuard(async () => {
    const titles = await api.teacher.moduleTitles();
    const body = h('div', { class: 'stack' });
    const sp = await sectionPicker(() => draw());
    const bar = (p) => h('span', { class: 'bar', style: { width: `${Math.max(2, p)}%`, maxWidth: '60%' }, role: 'img', 'aria-label': `${p}%` });
    const draw = async () => {
      clear(body);
      if (!sp.value()) return;
      const r = await api.teacher.reteach({ sectionId: sp.value() });
      body.append(h('h2', {}, t('teacher.reteachQuestions')));
      body.append(r.questions.length ? h('div', { class: 'table-wrap' }, h('table', { class: 'data' }, h('thead', {}, h('tr', {}, ['teacher.question', 'teacher.mission', 'teacher.correct'].map((k) => h('th', { scope: 'col' }, t(k))))),
        h('tbody', {}, r.questions.map((q) => h('tr', {}, h('td', {}, pick(q.text)), h('td', {}, pick(titles[q.moduleId] || {})), h('td', {}, bar(q.percentCorrect), ` ${num(q.percentCorrect)}% (${num(q.answers)})`)))))) : h('p', {}, t('teacher.nothingToReteach')));
      body.append(h('h2', {}, t('teacher.weakModules')));
      body.append(r.modules.length ? h('div', { class: 'table-wrap' }, h('table', { class: 'data' }, h('thead', {}, h('tr', {}, ['teacher.mission', 'teacher.avg', 'teacher.attempts'].map((k) => h('th', { scope: 'col' }, t(k))))),
        h('tbody', {}, r.modules.map((m) => h('tr', {}, h('td', {}, pick(titles[m.moduleId] || {})), h('td', {}, bar(m.avgPercent), ` ${num(m.avgPercent)}%`), h('td', {}, num(m.attempts))))))) : h('p', {}, t('teacher.noActivity')));
    };
    await draw();
    return h('div', { class: 'stack' }, h('h1', {}, t('teacher.reteach')), h('div', { class: 'row' }, h('label', { for: 'sec' }, t('teacher.section')), sp.sel), body, tBack());
  });
}

export function tHabits() {
  return wrapGuard(async () => {
    const body = h('div', { class: 'stack' });
    const sp = await sectionPicker(() => draw());
    const msg = msgBox();
    const draw = async () => {
      clear(body);
      if (!sp.value()) return;
      const rep = await api.teacher.habitReport({ sectionId: sp.value() });
      const byDay = new Map();
      for (const r of rep.rows) { const a = byDay.get(r.date) || { d: 0, n: 0 }; a.d += r.done > 0 ? 1 : 0; a.n += 1; byDay.set(r.date, a); }
      if (byDay.size) {
        const days = [...byDay.keys()].sort();
        const canvas = h('canvas', { role: 'img', 'aria-label': t('habit.adoption'), height: '120' });
        body.append(h('div', { class: 'card' }, h('h2', {}, t('habit.adoption')), canvas));
        drawChart(canvas, { type: 'line', data: { labels: days, datasets: [{ label: t('habit.adoption'), data: days.map((d) => Math.round((100 * byDay.get(d).d) / byDay.get(d).n)), borderColor: '#0b6e99', backgroundColor: '#0b6e99' }] }, options: { scales: { y: { min: 0, max: 100 } } } });
      }
      for (const hb of rep.habits) {
        const mine = rep.rows.filter((r) => r.habitId === hb.id);
        const todayRow = mine.find((r) => r.date === today());
        body.append(h('div', { class: 'card stack' }, h('h2', {}, pick(hb.label)),
          h('div', { class: 'row' },
            h('button', { class: 'btn', type: 'button', 'aria-pressed': String(!!(todayRow && todayRow.done)), onClick: async () => { try { await api.teacher.logClassHabit({ sectionId: sp.value(), habitId: hb.id, date: today(), done: true }); draw(); } catch (e) { fail(msg)(e); } } }, t('habit.classDone')),
            h('button', { class: 'btn', type: 'button', onClick: async () => { try { await api.teacher.logClassHabit({ sectionId: sp.value(), habitId: hb.id, date: today(), done: false }); draw(); } catch (e) { fail(msg)(e); } } }, t('habit.classNotDone'))),
          mine.length ? h('p', { class: 'muted' }, t('habit.days', { done: num(mine.filter((r) => r.done > 0).length), total: num(mine.length) }),
            ' ', h('span', { class: 'bar', style: { width: `${Math.round((100 * mine.filter((r) => r.done > 0).length) / mine.length)}%`, maxWidth: '60%' }, role: 'img', 'aria-label': t('habit.adoption') })) : h('p', { class: 'muted' }, t('teacher.noActivity'))));
      }
    };
    await draw();
    return h('div', { class: 'stack' }, h('h1', {}, t('teacher.habits')), h('div', { class: 'row' }, h('label', { for: 'sec' }, t('teacher.section')), sp.sel), msg, body, tBack());
  });
}

export function tBackup() {
  return wrapGuard(async () => {
    const list = await api.backup.list();
    const msg = h('p', { role: 'alert', 'aria-live': 'polite' });
    return h('div', { class: 'stack' }, h('h1', {}, t('teacher.backup')), h('p', {}, t('backup.help')),
      field('bk-pass', 'backup.password', { type: 'password', autocomplete: 'off', maxlength: '100' }), h('p', { class: 'muted' }, t('backup.passwordHelp')),
      h('div', { class: 'row' },
        h('button', { class: 'btn primary', type: 'button', onClick: async () => { try { const pw = val('bk-pass'); const r = await api.backup.create(pw ? { password: pw } : {}); msg.textContent = r.saved ? t('backup.saved') : ''; if (r.saved) go('tBackup'); } catch (e) { msg.textContent = t(e.messageKey || 'error.internal'); } } }, t('backup.create')),
        h('button', { class: 'btn', type: 'button', onClick: async () => { if (!window.confirm(t('backup.confirmRestore'))) return; try { const pw = val('bk-pass'); const r = await api.backup.restore(pw ? { password: pw } : {}); msg.textContent = r.restored ? t('backup.restarting') : ''; } catch (e) { msg.textContent = t(e.messageKey || 'error.internal'); } } }, t('backup.restore'))),
      msg, h('h2', {}, t('backup.recent')),
      list.length ? h('ul', {}, list.map((b) => h('li', {}, `${b.createdAt.slice(0, 16).replace('T', ' ')} — ${t(`backup.kind.${b.kind}`)}`))) : h('p', {}, t('teacher.noActivity')), tBack());
  });
}
