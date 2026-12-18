import { h, svg } from '../dom.js';
import { t, pick, num } from '../i18n.js';
import { go } from '../router.js';
import { api } from '../api.js';
import * as state from '../state.js';
import { guarded, familyKey, renderTopbar } from '../ui.js';

const FAMILY_COLOR = { hand: '#0b6e99', water: '#1d78b5', dental: '#6b5ca5', food: '#b45309', personal: '#8a4b00', school: '#265a73', habits: '#1b6e3c' };

/** One flat SVG plant. Stage 1..5 sets how tall it is and how many leaves it has. */
export function plant(stage, color) {
  const leaves = [];
  for (let i = 0; i < stage; i++) {
    const y = 90 - i * 14;
    const dir = i % 2 ? 1 : -1;
    leaves.push(svg('ellipse', { cx: 50 + dir * 12, cy: y, rx: 12, ry: 6, fill: color, transform: `rotate(${dir * -25} ${50 + dir * 12} ${y})` }));
  }
  return svg('svg', { viewBox: '0 0 100 110', role: 'img', class: 'plant' },
    svg('rect', { x: 20, y: 96, width: 60, height: 10, rx: 4, fill: '#8a7a5c' }),
    svg('rect', { x: 48, y: 96 - stage * 14, width: 4, height: stage * 14, fill: '#1b6e3c' }),
    ...leaves);
}

function statusOf(progress, id) { return (progress.find((p) => p.moduleId === id) || {}).status || 'not_started'; }

export function dashboard() {
  return h('section', { class: 'stack' }, guarded(async () => {
    const [profile, mods, progress, garden] = await Promise.all([api.students.getProfile(), null, api.learning.getProgress(), api.learning.getGarden()]);
    state.set({ student: profile });
    renderTopbar();
    const list = await api.content.listModules({ classLevelId: profile.classLevelId });
    const next = list.find((m) => statusOf(progress, m.id) !== 'completed');
    const done = list.filter((m) => statusOf(progress, m.id) === 'completed').length;
    return h('div', { class: 'stack' },
      h('h1', {}, t('dash.hello', { name: profile.displayName })),
      next ? h('button', { class: 'card clickable', type: 'button', onClick: () => go('mission', { moduleId: next.id }) },
        h('span', { class: 'pill warn' }, t('dash.daily')), h('h2', {}, pick(next.title)), h('p', { class: 'muted' }, pick(next.description)))
        : h('div', { class: 'card' }, h('p', {}, t('dash.allDone'))),
      h('div', { class: 'progress', role: 'progressbar', 'aria-valuemin': '0', 'aria-valuemax': String(list.length), 'aria-valuenow': String(done), 'aria-label': t('dash.progress') },
        h('span', { style: { width: `${list.length ? (done / list.length) * 100 : 0}%` } })),
      h('h2', {}, t('dash.missions')),
      list.length ? h('div', { class: 'grid' }, list.map((m) => {
        const st = statusOf(progress, m.id);
        return h('button', { class: 'card clickable', type: 'button', onClick: () => go('mission', { moduleId: m.id }) },
          h('span', { class: `pill ${st === 'completed' ? 'done' : ''}` }, t(`status.${st}`)),
          h('h2', {}, pick(m.title)), h('p', { class: 'muted' }, t(familyKey(m.family))));
      })) : h('div', { class: 'card' }, h('p', {}, t('dash.noMissions'))),
      h('div', { class: 'row' },
        h('button', { class: 'btn', type: 'button', onClick: () => go('garden') }, t('dash.garden'), ` (${num(garden.length)})`),
        h('button', { class: 'btn', type: 'button', onClick: () => go('badges') }, t('dash.badges'))));
  }));
}

export function garden() {
  return h('section', { class: 'stack' }, h('h1', {}, t('garden.title')), guarded(async () => {
    const items = await api.learning.getGarden();
    if (!items.length) return h('div', { class: 'card' }, h('p', {}, t('garden.empty')));
    return h('div', { class: 'grid' }, items.map((i) => h('div', { class: 'card center' },
      plant(i.stage, FAMILY_COLOR[i.itemId] || '#1b6e3c'), h('p', {}, t(i.itemId === 'habits' ? 'family.habits' : familyKey(i.itemId))), h('p', { class: 'muted' }, t('garden.stage', { n: i.stage })))));
  }), h('button', { class: 'btn', type: 'button', onClick: () => go('dashboard') }, '← ', t('common.back')));
}

export function badges() {
  return h('section', { class: 'stack' }, h('h1', {}, t('badges.title')), guarded(async () => {
    const list = await api.learning.getBadges();
    return h('div', { class: 'grid' }, list.map((b) => h('div', { class: 'card center', style: b.awardedAt ? {} : { opacity: '0.55' } },
      h('h2', {}, pick(b.name)), h('p', { class: 'muted' }, pick(b.description)),
      h('span', { class: `pill ${b.awardedAt ? 'done' : ''}` }, b.awardedAt ? t('badges.earned') : t('badges.locked')))));
  }), h('button', { class: 'btn', type: 'button', onClick: () => go('dashboard') }, '← ', t('common.back')));
}
