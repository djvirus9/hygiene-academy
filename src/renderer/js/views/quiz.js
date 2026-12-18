import { h, clear, announce } from '../dom.js';
import { t, pick, num } from '../i18n.js';
import { go } from '../router.js';
import { api } from '../api.js';
import { guarded, narrate, replayButton, backButton, errorCard } from '../ui.js';
import { audio } from '../audio.js';
import { nextItem } from './mission.js';

export function quiz({ module: mod, index, kind }) {
  return h('section', { class: 'stack' }, guarded(async () => {
    const attempt = await api.learning.startAttempt({ moduleId: mod.id, ...(kind ? { kind } : {}) });
    const box = h('div', { class: 'stack' });
    let n = 0;
    const show = () => {
      if (n >= attempt.questions.length) return finish();
      clear(box); box.append(question(attempt.questions[n], n));
    };
    async function finish() {
      try {
        const result = await api.learning.finishAttempt({ attemptId: attempt.attemptId });
        go('result', { result, module: mod, index });
      } catch (e) { clear(box); box.append(errorCard(e, finish)); }
    }
    function question(q, i) {
      narrate(q.audio);
      const started = Date.now();
      let chosen = [];
      let order = q.options.map((o) => o.id);
      let locked = false;
      const fb = h('div', { 'aria-live': 'polite' });
      const list = h('div', { class: 'stack', role: q.type === 'multi' ? 'group' : 'radiogroup', 'aria-label': pick(q.text) });
      const check = h('button', { class: 'btn primary', type: 'button' }, t('quiz.check'));
      const byId = Object.fromEntries(q.options.map((o) => [o.id, o]));

      const draw = (mark = {}) => {
        clear(list);
        if (q.type === 'sequence') {
          order.forEach((id, k) => list.append(h('div', { class: `option ${mark[id] || ''}` },
            h('strong', {}, num(k + 1)), h('span', { style: { flex: '1' } }, pick(byId[id].text)),
            locked ? null : h('button', { class: 'btn', type: 'button', 'aria-label': t('quiz.moveUp'), disabled: k === 0, onClick: () => { [order[k - 1], order[k]] = [order[k], order[k - 1]]; draw(); list.querySelectorAll('.btn')[k * 2 - 2 + 0]?.focus(); } }, '↑'),
            locked ? null : h('button', { class: 'btn', type: 'button', 'aria-label': t('quiz.moveDown'), disabled: k === order.length - 1, onClick: () => { [order[k + 1], order[k]] = [order[k], order[k + 1]]; draw(); list.querySelectorAll('.btn')[k * 2 + 1 + 0]?.focus(); } }, '↓'))));
        } else {
          q.options.forEach((o) => {
            const on = chosen.includes(o.id);
            list.append(h('button', { class: `option ${mark[o.id] || ''}`, type: 'button', role: q.type === 'multi' ? 'checkbox' : 'radio', 'aria-checked': String(on), disabled: locked, onClick: () => {
              chosen = q.type === 'multi' ? (on ? chosen.filter((x) => x !== o.id) : [...chosen, o.id]) : [o.id];
              draw(); list.querySelectorAll('.option')[q.options.indexOf(o)]?.focus(); check.disabled = !chosen.length;
            } }, pick(o.text)));
          });
        }
      };
      check.disabled = q.type !== 'sequence';
      draw();

      check.addEventListener('click', async () => {
        check.disabled = true;
        try {
          const response = q.type === 'sequence' ? { order } : { optionIds: chosen };
          const r = await api.learning.submitAnswer({ attemptId: attempt.attemptId, questionId: q.id, response, timeMs: Date.now() - started });
          clear(fb);
          if (r.isCorrect) {
            locked = true;
            draw(Object.fromEntries((r.correct.optionIds || r.correct.order).map((id) => [id, 'correct'])));
            fb.append(h('div', { class: 'feedback good' }, h('strong', {}, t('quiz.correct')), r.explanation ? h('p', {}, pick(r.explanation)) : null));
            narrate(r.explanationAudio);
            announce(t('quiz.correct'));
            check.hidden = true; fb.append(nextBtn());
          } else if (r.canRetry) {
            fb.append(h('div', { class: 'feedback retry' }, h('strong', {}, t('quiz.notYet'))));
            announce(t('quiz.notYet'));
            check.disabled = false; check.textContent = t('quiz.tryAgain');
            if (q.type !== 'sequence') { chosen = []; check.disabled = true; draw(); }
          } else {
            locked = true;
            const right = r.correct.optionIds || r.correct.order;
            draw(Object.fromEntries(right.map((id) => [id, 'correct'])));
            fb.append(h('div', { class: 'feedback retry' }, h('strong', {}, t('quiz.notYet')), h('p', {}, t('quiz.showAnswer')), r.explanation ? h('p', {}, pick(r.explanation)) : null));
            narrate(r.explanationAudio);
            check.hidden = true; fb.append(nextBtn());
          }
        } catch (e) { fb.append(errorCard(e)); check.disabled = false; }
      });
      const nextBtn = () => h('button', { class: 'btn primary', type: 'button', onClick: () => { n++; show(); } }, n + 1 >= attempt.questions.length ? t('quiz.finish') : t('common.next'));

      return h('div', { class: 'stack' },
        h('p', { class: 'muted' }, t('quiz.progress', { n: num(i + 1), total: num(attempt.questions.length) })),
        h('h1', {}, pick(q.text)),
        q.image ? h('img', { src: q.image, alt: '', style: { maxWidth: '100%', maxHeight: '240px', alignSelf: 'start' } }) : null,
        q.type === 'multi' ? h('p', { class: 'muted' }, t('quiz.multiHint')) : null,
        q.type === 'sequence' ? h('p', { class: 'muted' }, t('quiz.sequenceHint')) : null,
        list, fb, h('div', { class: 'row' }, check, replayButton(), backButton('mission', { moduleId: mod.id })));
    }
    show();
    return box;
  }));
}

export function result({ result: r, module: mod, index }) {
  audio.stop();
  const hasNext = mod.items[index + 1];
  if (r.pre) {
    return h('section', { class: 'stack center' }, h('h1', {}, t('result.preDone')), h('p', {}, t('result.preHelp')),
      h('button', { class: 'btn primary', type: 'button', onClick: () => go('mission', { moduleId: mod.id }) }, t('common.next')));
  }
  return h('section', { class: 'stack center' },
    h('h1', {}, t(r.passed ? 'result.passed' : 'result.keepGoing')),
    h('div', { class: 'card' }, h('h2', {}, `${num(r.score)} / ${num(r.maxScore)}`), h('p', {}, `${num(r.percent)}%`),
      r.pointsEarned ? h('p', { class: 'pill done' }, `+${num(r.pointsEarned)} ${t('common.points')}`) : h('p', { class: 'muted' }, t('result.noNewPoints'))),
    r.garden ? h('div', { class: 'card' }, h('p', {}, t('result.gardenGrew'))) : null,
    ...r.newBadges.map((b) => h('div', { class: 'card feedback good' }, h('p', {}, t('result.newBadge')), h('h2', {}, pick(b.name)), h('p', {}, pick(b.description)))),
    h('div', { class: 'row', style: { justifyContent: 'center' } },
      h('button', { class: 'btn', type: 'button', onClick: () => go('quiz', { module: mod, index }) }, t('result.again')),
      hasNext ? h('button', { class: 'btn primary', type: 'button', onClick: () => nextItem(mod, index) }, t('common.next')) : null,
      h('button', { class: 'btn', type: 'button', onClick: () => go('dashboard') }, t('common.home'))));
}
