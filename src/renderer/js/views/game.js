import { h, clear } from '../dom.js';
import { t, pick, num } from '../i18n.js';
import { api } from '../api.js';
import { guarded, backButton } from '../ui.js';
import { nextItem } from './mission.js';

/** Config-driven "order the steps" game. New games are JSON files in content/games, no code needed. */
export function game({ module: mod, index }) {
  const it = mod.items[index];
  return h('section', { class: 'stack' }, guarded(async () => {
    const g = await api.content.getGame({ gameId: it.gameId });
    const want = g.steps.slice().sort((a, b) => a.order - b.order).map((s) => s.id);
    const byId = Object.fromEntries(g.steps.map((s) => [s.id, s]));
    let order = g.steps.map((s) => s.id);
    const list = h('div', { class: 'stack' });
    const fb = h('div', { 'aria-live': 'polite' });
    let done = false;
    const draw = () => {
      clear(list);
      order.forEach((id, k) => list.append(h('div', { class: `option ${done ? 'correct' : ''}` },
        h('strong', {}, num(k + 1)), h('span', { style: { flex: '1' } }, pick(byId[id].text)),
        done ? null : h('button', { class: 'btn', type: 'button', 'aria-label': t('quiz.moveUp'), disabled: k === 0, onClick: () => { [order[k - 1], order[k]] = [order[k], order[k - 1]]; draw(); } }, '↑'),
        done ? null : h('button', { class: 'btn', type: 'button', 'aria-label': t('quiz.moveDown'), disabled: k === order.length - 1, onClick: () => { [order[k + 1], order[k]] = [order[k], order[k + 1]]; draw(); } }, '↓'))));
    };
    draw();
    const check = h('button', { class: 'btn primary', type: 'button', onClick: () => {
      clear(fb);
      if (order.every((id, i) => id === want[i])) {
        done = true; draw(); check.hidden = true;
        fb.append(h('div', { class: 'feedback good' }, h('strong', {}, t('game.win'))));
        api.learning.markItem({ moduleId: mod.id, itemType: 'game' }).catch(() => {});
        fb.append(h('button', { class: 'btn primary', type: 'button', onClick: () => nextItem(mod, index) }, t('common.next')));
      } else fb.append(h('div', { class: 'feedback retry' }, h('strong', {}, t('quiz.notYet'))));
    } }, t('quiz.check'));
    return h('div', { class: 'stack' }, h('h1', {}, pick(g.title)), h('p', {}, pick(g.prompt)), list, fb, h('div', { class: 'row' }, check, backButton('mission', { moduleId: mod.id })));
  }));
}
