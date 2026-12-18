import { audio } from './audio.js';
import { clear, announce } from './dom.js';

const routes = new Map();
let currentName = null;
let renderToken = 0;
let afterRender = () => {};
export function onRendered(fn) { afterRender = fn; }

export function define(name, render) { routes.set(name, render); }
export function current() { return currentName; }

/** Navigate: stop audio, clear the screen, render, move focus. Stale async renders are dropped. */
export async function go(name, params = {}) {
  const render = routes.get(name);
  if (!render) throw new Error(`unknown route ${name}`);
  const token = ++renderToken;
  audio.stop();
  const main = document.getElementById('main');
  currentName = name;
  document.documentElement.dataset.route = name;
  clear(main);
  try {
    const node = await render(params);
    if (token !== renderToken) return;
    if (node) main.append(node);
  } catch (e) {
    console.error('render failed', name, e);
  }
  afterRender(name);
  main.focus({ preventScroll: true });
  announce(document.title);
}
