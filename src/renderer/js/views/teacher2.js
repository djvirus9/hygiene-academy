import { h, clear } from '../dom.js';
import { t, pick, num, _dicts } from '../i18n.js';
import { go } from '../router.js';
import { api } from '../api.js';
import * as state from '../state.js';
import { guarded, drawChart } from '../ui.js';

const field = (id, labelKey, attrs = {}) => h('div', { class: 'field' }, h('label', { for: id }, t(labelKey)), h('input', { id, ...attrs }));
const area = (id, labelKey, value = '') => h('div', { class: 'field' }, h('label', { for: id }, t(labelKey)), h('textarea', { id, rows: '2', style: { font: 'inherit', padding: '8px 12px', border: '2px solid var(--line)', borderRadius: 'var(--radius)' } }, value));
const val = (id) => document.getElementById(id).value;
const back = (route = 'tHome', params) => h('button', { class: 'btn hide-print', type: 'button', onClick: () => go(route, params) }, '← ', t('common.back'));
const msgBox = () => h('p', { role: 'alert', 'aria-live': 'polite', class: 'error-text' });
const infoBox = () => h('p', { role: 'status', 'aria-live': 'polite' });
const fail = (box) => (e) => { box.textContent = t(e.messageKey || 'error.internal', e.details); };
const wrap = (fn) => h('section', { class: 'stack' }, guarded(fn));
const FAMILIES = ['hand', 'water', 'dental', 'food', 'personal', 'school', 'habits'];
const selectOf = (id, labelKey, options, current) => h('div', { class: 'field' }, h('label', { for: id }, t(labelKey)),
  h('select', { id }, options.map(([v, label]) => h('option', { value: v, selected: v === current }, label))));
const classOptions = (classes) => classes.map((c) => [c.id, t(`class.${c.id}`)]);

/* ================= lessons (authoring) ================= */

export function tLessons() {
  return wrap(async () => {
    const { classes } = await api.teacher.listSections();
    const msg = msgBox();
    const filter = state.get().tClass || 'class-4';
    const mods = await api.teacher.listModules({ classLevelId: filter });
    return h('div', { class: 'stack' }, h('h1', {}, t('lessons.title')), h('p', { class: 'muted' }, t('lessons.help')),
      h('div', { class: 'field' }, h('label', { for: 'cf' }, t('teacher.class')),
        h('select', { id: 'cf', onChange: (e) => { state.set({ tClass: e.target.value }); go('tLessons'); } }, classes.map((c) => h('option', { value: c.id, selected: c.id === filter }, t(`class.${c.id}`))))),
      mods.length ? h('div', { class: 'table-wrap' }, h('table', { class: 'data' }, h('thead', {}, h('tr', {}, ['teacher.mission', 'teacher.status', 'lessons.source', 'lessons.questions', ''].map((k) => h('th', { scope: 'col' }, k ? t(k) : '')))),
        h('tbody', {}, mods.map((m) => h('tr', {},
          h('td', {}, pick(m.title)), h('td', {}, h('span', { class: `pill ${m.status === 'published' ? 'done' : 'warn'}` }, t(`lessons.status.${m.status}`))),
          h('td', {}, t(`lessons.src.${m.source}`)), h('td', {}, num(m.questions)),
          h('td', {}, h('div', { class: 'row' },
            h('button', { class: 'btn', type: 'button', onClick: () => go('tQuestions', { moduleId: m.id, title: pick(m.title) }) }, t('lessons.questionsBtn')),
            h('button', { class: 'btn', type: 'button', onClick: () => go('tPreview', { moduleId: m.id }) }, t('lessons.preview')),
            m.source === 'teacher' ? h('button', { class: 'btn', type: 'button', onClick: () => go('tModuleEdit', { moduleId: m.id }) }, t('teacher.edit')) : null,
            m.source === 'teacher' ? h('button', { class: 'btn', type: 'button', onClick: async () => { try { await api.teacher.updateModule({ id: m.id, status: m.status === 'published' ? 'draft' : 'published' }); go('tLessons'); } catch (e) { fail(msg)(e); } } }, t(m.status === 'published' ? 'lessons.unpublish' : 'lessons.publish')) : null,
            m.source === 'teacher' ? h('button', { class: 'btn', type: 'button', onClick: async () => { try { const r = await api.teacher.exportPack({ moduleIds: [m.id] }); msg.textContent = r.saved ? t('teacher.exported') : ''; } catch (e) { fail(msg)(e); } } }, t('lessons.export')) : null))))))) : h('p', {}, t('lessons.none')),
      msg, h('div', { class: 'card stack' }, h('h2', {}, t('lessons.new')),
        selectOf('nm-fam', 'lessons.family', FAMILIES.map((f) => [f, t(`family.${f}`)]), 'hand'),
        field('nm-hi', 'lessons.titleHi', { maxlength: '120' }), field('nm-en', 'lessons.titleEn', { maxlength: '120' }),
        h('button', { class: 'btn primary', type: 'button', onClick: async () => { try { const r = await api.teacher.createModule({ classLevelId: filter, family: val('nm-fam'), titleHi: val('nm-hi'), titleEn: val('nm-en') }); go('tQuestions', { moduleId: r.id, title: val('nm-hi') }); } catch (e) { fail(msg)(e); } } }, t('lessons.create'))),
      back());
  });
}

export function tModuleEdit({ moduleId }) {
  return wrap(async () => {
    const mods = await api.teacher.listModules({});
    const m = mods.find((x) => x.id === moduleId);
    const prev = await api.teacher.previewModule({ id: moduleId });
    const msg = msgBox(); const info = infoBox();
    let videoRef;
    const save = async (status) => {
      try {
        await api.teacher.updateModule({ id: moduleId, family: val('me-fam'), titleHi: val('me-hi'), titleEn: val('me-en'), descHi: val('me-dhi'), descEn: val('me-den'), videoRef, ...(status ? { status } : {}) });
        info.textContent = t('settings.saved'); msg.textContent = '';
      } catch (e) { fail(msg)(e); info.textContent = ''; }
    };
    const has = prev.module.items.some((i) => i.type === 'video');
    return h('div', { class: 'stack' }, h('h1', {}, t('lessons.editTitle')),
      selectOf('me-fam', 'lessons.family', FAMILIES.map((f) => [f, t(`family.${f}`)]), m.family),
      field('me-hi', 'lessons.titleHi', { value: m.title.hi || '', maxlength: '120' }), field('me-en', 'lessons.titleEn', { value: m.title.en || '', maxlength: '120' }),
      field('me-dhi', 'lessons.descHi', { value: prev.module.description.hi || '', maxlength: '300' }), field('me-den', 'lessons.descEn', { value: prev.module.description.en || '', maxlength: '300' }),
      h('div', { class: 'card stack' }, h('p', {}, t(has ? 'lessons.hasVideo' : 'lessons.noVideo')), h('p', { class: 'muted' }, t('lessons.videoHelp')),
        h('button', { class: 'btn', type: 'button', onClick: async () => { try { const r = await api.teacher.importMedia({ kind: 'video' }); if (r.imported) { videoRef = r.ref; info.textContent = t('media.chosen'); } } catch (e) { fail(msg)(e); } } }, t('lessons.pickVideo'))),
      msg, info,
      h('div', { class: 'row' }, h('button', { class: 'btn primary', type: 'button', onClick: () => save() }, t('common.save')),
        h('button', { class: 'btn', type: 'button', onClick: () => save(m.status === 'published' ? 'draft' : 'published') }, t(m.status === 'published' ? 'lessons.unpublish' : 'lessons.publish')), back('tLessons')));
  });
}

/* ================= questions ================= */

export function tQuestions({ moduleId, title }) {
  return wrap(async () => {
    const qs = await api.teacher.listQuestions({ moduleId });
    const msg = msgBox();
    const act = (fn) => async () => { try { await fn(); go('tQuestions', { moduleId, title }); } catch (e) { fail(msg)(e); } };
    return h('div', { class: 'stack' }, h('h1', {}, title || t('lessons.questionsBtn')),
      qs.length ? h('div', { class: 'table-wrap' }, h('table', { class: 'data' }, h('thead', {}, h('tr', {}, ['teacher.question', 'lessons.type', 'teacher.status', ''].map((k) => h('th', { scope: 'col' }, k ? t(k) : '')))),
        h('tbody', {}, qs.map((q, i) => h('tr', {}, h('td', {}, pick(q.text), q.hasAudio ? '' : h('span', { class: 'muted' }, ` (${t('author.noAudio')})`)), h('td', {}, t(`qtype.${q.type}`)),
          h('td', {}, h('span', { class: `pill ${q.status === 'published' ? 'done' : 'warn'}` }, t(`qstatus.${q.status}`)), q.editable ? '' : h('span', { class: 'muted' }, ` ${t('lessons.src.pack')}`)),
          h('td', {}, h('div', { class: 'row' },
            q.editable ? h('button', { class: 'btn', type: 'button', onClick: () => go('tQuestionForm', { moduleId, title, id: q.id }) }, t('teacher.edit')) : null,
            h('button', { class: 'btn', type: 'button', onClick: act(() => api.teacher.duplicateQuestion({ id: q.id })) }, t('author.duplicate')),
            q.editable ? h('button', { class: 'btn', type: 'button', onClick: act(() => api.teacher.setQuestionStatus({ id: q.id, status: q.status === 'published' ? 'inactive' : 'published' })) }, t(q.status === 'published' ? 'author.deactivate' : 'author.activate')) : null,
            h('button', { class: 'btn', type: 'button', 'aria-label': t('quiz.moveUp'), disabled: i === 0, onClick: act(() => { const ids = qs.map((x) => x.id); [ids[i - 1], ids[i]] = [ids[i], ids[i - 1]]; return api.teacher.reorderQuestions({ moduleId, ids }); }) }, '↑'),
            h('button', { class: 'btn', type: 'button', 'aria-label': t('quiz.moveDown'), disabled: i === qs.length - 1, onClick: act(() => { const ids = qs.map((x) => x.id); [ids[i + 1], ids[i]] = [ids[i], ids[i + 1]]; return api.teacher.reorderQuestions({ moduleId, ids }); }) }, '↓')))))))) : h('p', {}, t('lessons.noQuestions')),
      msg, h('div', { class: 'row' }, h('button', { class: 'btn primary', type: 'button', onClick: () => go('tQuestionForm', { moduleId, title }) }, t('author.add')), back('tLessons')));
  });
}

/** Draws a question the way a student sees it. Used for live preview and module preview. */
export function questionPreview(q, { showAnswers = true } = {}) {
  const imgUrl = q.imageUrl || (q.imageRef ? `app-media://content/${q.imageRef}` : null);
  return h('div', { class: 'card stack' },
    h('h2', {}, q.textHi || t('author.previewEmpty')), imgUrl ? h('img', { src: imgUrl, alt: '', style: { maxWidth: '100%', maxHeight: '200px' } }) : null,
    h('div', { class: 'stack' }, (q.options || []).map((o, i) => h('div', { class: `option ${showAnswers && q.type !== 'sequence' && o.correct ? 'correct' : ''}` },
      q.type === 'sequence' ? h('strong', {}, num(i + 1)) : null, o.textHi || '…'))),
    q.audioRef ? h('p', { class: 'muted' }, t('author.hasAudio')) : h('p', { class: 'muted' }, t('author.noAudio')),
    q.explanationHi ? h('div', { class: 'feedback good' }, q.explanationHi) : null);
}

export function tQuestionForm({ moduleId, title, id }) {
  return wrap(async () => {
    const existing = id ? (await api.teacher.listQuestions({ moduleId })).find((q) => q.id === id) : null;
    const form = {
      type: existing ? existing.type : 'single', points: existing ? existing.points : 10, difficulty: existing ? existing.difficulty : 1,
      imageRef: existing && existing.imageRef, audioRef: existing && existing.audioRef,
      options: existing ? existing.options.map((o) => ({ textHi: o.text.hi || '', textEn: o.text.en || '', correct: o.correct })) : [{ textHi: '', textEn: '', correct: true }, { textHi: '', textEn: '', correct: false }],
    };
    const msg = msgBox(); const info = infoBox();
    const previewBox = h('div', { 'aria-live': 'polite' });
    const optBox = h('div', { class: 'stack' });
    // Before the form is attached to the page the fields do not exist yet; fall back to the saved values.
    const live = (id, fallback = '') => { const el = document.getElementById(id); return el ? el.value : fallback; };
    const ex = existing || {};
    const read = () => ({
      type: form.type, textHi: live('q-hi', (ex.text || {}).hi || ''), textEn: live('q-en', (ex.text || {}).en || ''),
      explanationHi: live('q-ehi', (ex.explanation || {}).hi || ''), explanationEn: live('q-een', (ex.explanation || {}).en || ''),
      points: Number(live('q-pts', form.points)) || 10, difficulty: Number(live('q-diff', form.difficulty)) || 1, imageRef: form.imageRef || undefined, audioRef: form.audioRef || undefined,
      options: form.options.map((o) => ({ ...o })),
    });
    const refresh = () => { clear(previewBox); previewBox.append(h('h2', {}, t('author.preview')), questionPreview(read())); };
    const syncOptions = () => {
      if (form.type === 'truefalse') {
        const cur = form.options.findIndex((o) => o.correct);
        form.options = [{ textHi: _dicts.hi['quiz.true'], textEn: _dicts.en['quiz.true'], correct: cur !== 1 }, { textHi: _dicts.hi['quiz.false'], textEn: _dicts.en['quiz.false'], correct: cur === 1 }];
      }
      drawOptions();
    };
    function drawOptions() {
      clear(optBox);
      const single = ['single', 'truefalse', 'image'].includes(form.type);
      form.options.forEach((o, i) => optBox.append(h('div', { class: 'card stack' },
        h('div', { class: 'field' }, h('label', { for: `o-hi-${i}` }, t('author.optionHi', { n: num(i + 1) })), h('input', { id: `o-hi-${i}`, value: o.textHi, maxlength: '300', disabled: form.type === 'truefalse', onInput: (e) => { o.textHi = e.target.value; refresh(); } })),
        h('div', { class: 'field' }, h('label', { for: `o-en-${i}` }, t('author.optionEn', { n: num(i + 1) })), h('input', { id: `o-en-${i}`, value: o.textEn, maxlength: '300', disabled: form.type === 'truefalse', onInput: (e) => { o.textEn = e.target.value; } })),
        h('div', { class: 'row' },
          form.type === 'sequence' ? null : h('label', {}, h('input', { type: single ? 'radio' : 'checkbox', name: 'correct', checked: o.correct, onChange: (e) => { if (single) form.options.forEach((x) => { x.correct = false; }); o.correct = e.target.checked; refresh(); } }), ' ', t('author.correct')),
          form.type === 'sequence' ? h('button', { class: 'btn', type: 'button', 'aria-label': t('quiz.moveUp'), disabled: i === 0, onClick: () => { [form.options[i - 1], form.options[i]] = [form.options[i], form.options[i - 1]]; drawOptions(); refresh(); } }, '↑') : null,
          form.type === 'sequence' ? h('button', { class: 'btn', type: 'button', 'aria-label': t('quiz.moveDown'), disabled: i === form.options.length - 1, onClick: () => { [form.options[i + 1], form.options[i]] = [form.options[i], form.options[i + 1]]; drawOptions(); refresh(); } }, '↓') : null,
          form.type !== 'truefalse' && form.options.length > 2 ? h('button', { class: 'btn', type: 'button', onClick: () => { form.options.splice(i, 1); drawOptions(); refresh(); } }, t('author.removeOption')) : null))));
      if (form.type !== 'truefalse' && form.options.length < 8) optBox.append(h('button', { class: 'btn', type: 'button', onClick: () => { form.options.push({ textHi: '', textEn: '', correct: false }); drawOptions(); } }, t('author.addOption')));
    }
    const media = (kind, key, labelKey) => h('div', { class: 'row' }, h('button', { class: 'btn', type: 'button', onClick: async () => {
      try { const r = await api.teacher.importMedia({ kind }); if (r.imported) { form[key] = r.ref; info.textContent = t('media.chosen'); msg.textContent = ''; refresh(); } } catch (e) { fail(msg)(e); }
    } }, t(labelKey)), h('button', { class: 'btn ghost', type: 'button', onClick: () => { form[key] = null; refresh(); } }, t('author.removeMedia')));
    const typeSel = h('select', { id: 'q-type', onChange: (e) => { form.type = e.target.value; if (form.type === 'sequence') form.options.forEach((o) => { o.correct = false; }); else if (!form.options.some((o) => o.correct)) form.options[0].correct = true; syncOptions(); refresh(); } },
      ['single', 'truefalse', 'multi', 'sequence', 'image'].map((k) => h('option', { value: k, selected: k === form.type }, t(`qtype.${k}`))));
    const node = h('div', { class: 'stack' }, h('h1', {}, t(id ? 'author.editQuestion' : 'author.add')),
      h('div', { class: 'field' }, h('label', { for: 'q-type' }, t('lessons.type')), typeSel),
      h('div', { class: 'field' }, h('label', { for: 'q-hi' }, t('author.questionHi')), h('input', { id: 'q-hi', value: existing ? existing.text.hi || '' : '', maxlength: '400', onInput: refresh })),
      field('q-en', 'author.questionEn', { value: existing ? existing.text.en || '' : '', maxlength: '400' }),
      h('div', { class: 'card stack' }, h('h2', {}, t('author.options')), optBox),
      media('image', 'imageRef', 'author.pickImage'), media('audio', 'audioRef', 'author.pickAudio'),
      h('p', { class: 'muted' }, t('author.audioHelp')),
      area('q-ehi', 'author.explanationHi', existing && existing.explanation ? existing.explanation.hi || '' : ''), area('q-een', 'author.explanationEn', existing && existing.explanation ? existing.explanation.en || '' : ''),
      h('div', { class: 'row' }, field('q-pts', 'author.points', { type: 'number', min: '1', max: '100', value: String(form.points) }), field('q-diff', 'author.difficulty', { type: 'number', min: '1', max: '3', value: String(form.difficulty) })),
      msg, info,
      h('div', { class: 'row' }, h('button', { class: 'btn primary', type: 'button', onClick: async () => {
        const d = read();
        if (!d.textHi.trim() || d.options.some((o) => !o.textHi.trim())) { msg.textContent = t('author.hindiRequired'); return; } // blocked before it reaches the server
        try { await api.teacher.saveQuestion({ ...(id ? { id } : {}), moduleId, ...d }); go('tQuestions', { moduleId, title }); } catch (e) { fail(msg)(e); }
      } }, t('common.save')), back('tQuestions', { moduleId, title })),
      previewBox);
    syncOptions(); refresh();
    return node;
  });
}

export function tPreview({ moduleId }) {
  return wrap(async () => {
    const { module: m, questions } = await api.teacher.previewModule({ id: moduleId });
    return h('div', { class: 'stack' }, h('h1', {}, pick(m.title)), h('p', {}, pick(m.description)), h('p', { class: 'muted' }, t('lessons.previewHelp')),
      h('ol', {}, m.items.map((it) => h('li', {}, t(`item.${it.type}`), it.type === 'reading' ? ` — ${pick(it.text)}` : ''))),
      ...questions.map((q) => questionPreview({ type: q.type, textHi: pick(q.text), imageUrl: q.imageUrl, audioRef: q.audioRef, explanationHi: q.explanation ? pick(q.explanation) : '', options: q.options.map((o) => ({ textHi: pick(o.text), correct: o.correct })) })),
      back('tLessons'));
  });
}

/* ================= exchange: content packs and results packs ================= */

export function tExchange() {
  const msg = msgBox(); const out = h('div', { class: 'stack', 'aria-live': 'polite' });
  const packCard = h('div', { class: 'card stack' }, h('h2', {}, t('exchange.contentTitle')), h('p', { class: 'muted' }, t('exchange.contentHelp')));
  packCard.append(h('button', { class: 'btn', type: 'button', onClick: async () => {
    clear(out); msg.textContent = '';
    try {
      const r = await api.packs.preview();
      if (!r.chosen) return;
      out.append(h('h3', {}, `${r.packId} ${r.version}`), h('ul', {}, r.modules.map((m) => h('li', {}, `${t(`exchange.${m.status}`)}: ${pick(m.title)}`))),
        ...r.conflicts.map((c) => h('p', { class: 'error-text' }, t('exchange.conflict', { id: c.id }))));
      out.append(h('button', { class: 'btn primary', type: 'button', onClick: async () => { try { await api.packs.apply(); clear(out); out.append(h('p', {}, t('exchange.done'))); } catch (e) { fail(msg)(e); } } }, t('exchange.apply')));
    } catch (e) { fail(msg)(e); if (e.details && e.details.problems) out.append(h('ul', {}, e.details.problems.map((p) => h('li', {}, `${p.file}: ${p.problem}`)))); }
  } }, t('exchange.chooseContent')));
  const resCard = h('div', { class: 'card stack' }, h('h2', {}, t('exchange.resultsTitle')), h('p', { class: 'muted' }, t('exchange.resultsHelp')),
    h('div', { class: 'row' },
      h('button', { class: 'btn', type: 'button', onClick: async () => { try { const r = await api.results.export(); msg.textContent = ''; out.textContent = r.saved ? t('teacher.exported') : ''; } catch (e) { fail(msg)(e); } } }, t('exchange.exportResults')),
      h('button', { class: 'btn', type: 'button', onClick: async () => {
        clear(out); msg.textContent = '';
        try {
          const r = await api.results.preview();
          if (!r.chosen) return;
          out.append(h('p', {}, t('exchange.willAdd', { students: num(r.added.students), attempts: num(r.added.attempts), events: num(r.added.activity_events) })));
          if (r.skipped.students.length) out.append(h('p', { class: 'error-text' }, t('exchange.skippedStudents', { n: num(r.skipped.students.length) })));
          out.append(h('button', { class: 'btn primary', type: 'button', onClick: async () => { try { const x = await api.results.apply(); clear(out); out.append(h('p', {}, t('exchange.merged', { students: num(x.added.students), attempts: num(x.added.attempts) }))); } catch (e) { fail(msg)(e); } } }, t('exchange.apply')));
        } catch (e) { fail(msg)(e); }
      } }, t('exchange.importResults'))));
  return h('section', { class: 'stack' }, h('h1', {}, t('teacher.exchange')), packCard, resCard, msg, out, back());
}

/* ================= assessment, year rollover, settings ================= */

export function tAssessment() {
  return wrap(async () => {
    const { sections } = await api.teacher.listSections();
    const cur = sections.filter((s) => s.isCurrent);
    const secId = (cur.find((s) => s.id === state.get().tSection) || cur[0] || {}).id;
    const mods = await api.teacher.listModules({});
    const rep = secId ? await api.teacher.assessmentReport({ sectionId: secId }) : [];
    const titles = Object.fromEntries(mods.map((m) => [m.id, pick(m.title)]));
    const canvas = h('canvas', { role: 'img', 'aria-label': t('assess.chartLabel'), height: '160' });
    const node = h('div', { class: 'stack' }, h('h1', {}, t('teacher.assessment')), h('p', { class: 'muted' }, t('assess.help')),
      h('div', { class: 'field' }, h('label', { for: 'sec' }, t('teacher.section')),
        h('select', { id: 'sec', onChange: (e) => { state.set({ tSection: e.target.value }); go('tAssessment'); } }, cur.map((s) => h('option', { value: s.id, selected: s.id === secId }, `${t(`class.${s.classLevelId}`)} ${s.name}`)))),
      h('h2', {}, t('assess.modules')),
      h('div', { class: 'table-wrap' }, h('table', { class: 'data' }, h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, t('teacher.mission')), h('th', { scope: 'col' }, t('assess.enabled')))),
        h('tbody', {}, mods.map((m) => h('tr', {}, h('td', {}, pick(m.title)), h('td', {}, h('label', {}, h('input', { type: 'checkbox', checked: m.assessment, onChange: async (e) => { await api.teacher.setAssessment({ moduleId: m.id, on: e.target.checked }); } }), ' ', t('assess.on')))))))),
      h('h2', {}, t('assess.report')),
      rep.length ? h('div', { class: 'stack' }, h('div', { class: 'table-wrap' }, h('table', { class: 'data' }, h('thead', {}, h('tr', {}, ['teacher.mission', 'assess.students', 'assess.before', 'assess.after', 'assess.change'].map((k) => h('th', { scope: 'col' }, t(k))))),
        h('tbody', {}, rep.map((r) => h('tr', {}, h('td', {}, titles[r.moduleId] || r.moduleId), h('td', {}, num(r.n)), h('td', {}, `${num(r.avgPre)}%`), h('td', {}, `${num(r.avgPost)}%`), h('td', {}, `${r.change > 0 ? '+' : ''}${num(r.change)}`)))))), canvas) : h('p', {}, t('assess.noData')),
      back());
    if (rep.length) drawChart(canvas, { type: 'bar', data: { labels: rep.map((r) => titles[r.moduleId] || r.moduleId), datasets: [{ label: t('assess.before'), data: rep.map((r) => r.avgPre), backgroundColor: '#b45309' }, { label: t('assess.after'), data: rep.map((r) => r.avgPost), backgroundColor: '#0b6e99' }] }, options: { scales: { y: { min: 0, max: 100 } } } });
    return node;
  });
}

export function tYear() {
  const msg = msgBox(); const out = h('div', { class: 'stack', 'aria-live': 'polite' });
  const preview = async () => {
    clear(out); msg.textContent = '';
    try {
      const r = await api.year.rollover({ label: val('yr-label'), dryRun: true });
      out.append(h('p', {}, t('year.preview', { promoted: num(r.promoted), left: num(r.left), sections: num(r.sections) })),
        h('button', { class: 'btn primary', type: 'button', onClick: async () => {
          if (!window.confirm(t('year.confirm'))) return;
          try { await api.year.rollover({ label: val('yr-label'), dryRun: false }); clear(out); out.append(h('p', {}, t('year.done'))); } catch (e) { fail(msg)(e); }
        } }, t('year.apply')));
    } catch (e) { fail(msg)(e); }
  };
  return h('section', { class: 'stack' }, h('h1', {}, t('teacher.year')), h('p', {}, t('year.help')),
    field('yr-label', 'year.label', { placeholder: '2026-27', maxlength: '20' }), msg,
    h('button', { class: 'btn', type: 'button', onClick: preview }, t('year.previewBtn')), out, back());
}

export function tSettings() {
  return wrap(async () => {
    const s = await api.teacher.getDeviceSettings();
    const msg = msgBox(); const info = infoBox();
    const set = async (key, value) => { try { await api.teacher.setDeviceSetting({ key, value }); info.textContent = t('settings.saved'); msg.textContent = ''; state.set({ settings: { ...state.get().settings, [key]: value } }); } catch (e) { fail(msg)(e); info.textContent = ''; } };
    const onOff = (key, labelKey, helpKey) => h('div', { class: 'card stack' }, h('label', {}, h('input', { type: 'checkbox', checked: s[key] === 'on', onChange: (e) => set(key, e.target.checked ? 'on' : 'off') }), ' ', h('strong', {}, t(labelKey))), h('p', { class: 'muted' }, t(helpKey)));
    return h('div', { class: 'stack' }, h('h1', {}, t('teacher.settings')),
      onOff('kiosk_mode', 'tsettings.kiosk', 'tsettings.kioskHelp'), onOff('low_resource', 'tsettings.lowResource', 'tsettings.lowResourceHelp'),
      onOff('allow_self_registration', 'tsettings.selfReg', 'tsettings.selfRegHelp'), onOff('narration_default', 'tsettings.narration', 'tsettings.narrationHelp'),
      h('div', { class: 'card stack' }, field('st-timeout', 'tsettings.timeout', { type: 'number', min: '30', max: '1800', value: s.inactivity_timeout_sec || '120' }), h('button', { class: 'btn', type: 'button', onClick: () => set('inactivity_timeout_sec', val('st-timeout')) }, t('common.save')),
        field('st-school', 'tsettings.school', { value: s.school_name || '', maxlength: '60' }), h('button', { class: 'btn', type: 'button', onClick: () => set('school_name', val('st-school')) }, t('common.save'))),
      msg, info,
      h('div', { class: 'card stack' }, h('h2', {}, t('tsettings.account')),
        field('pw-old', 'tsettings.oldPassword', { type: 'password', autocomplete: 'current-password' }), field('pw-new', 'teacher.newPassword', { type: 'password', autocomplete: 'new-password' }),
        h('button', { class: 'btn', type: 'button', onClick: async () => { try { await api.auth.changePassword({ oldPassword: val('pw-old'), newPassword: val('pw-new') }); info.textContent = t('settings.saved'); msg.textContent = ''; } catch (e) { fail(msg)(e); } } }, t('tsettings.changePassword'))),
      h('div', { class: 'card stack' }, h('h2', {}, t('tsettings.addAdmin')), p2(),
        h('button', { class: 'btn', type: 'button', onClick: async () => { try { const r = await api.auth.addAdmin({ name: val('ad-name'), username: val('ad-user'), password: val('ad-pass') }); go('recoveryKey', { key: r.recoveryKey, next: 'tSettings' }); } catch (e) { fail(msg)(e); } } }, t('tsettings.addAdmin'))),
      h('div', { class: 'row' }, h('button', { class: 'btn', type: 'button', onClick: async () => { if (window.confirm(t('tsettings.confirmQuit'))) await api.teacher.quitApp(); } }, t('tsettings.quit')), back()));
  });
}
const p2 = () => h('div', { class: 'stack' }, field('ad-name', 'teacher.name', { maxlength: '60' }), field('ad-user', 'teacher.username', { maxlength: '30' }), field('ad-pass', 'teacher.password', { type: 'password', autocomplete: 'new-password' }));
