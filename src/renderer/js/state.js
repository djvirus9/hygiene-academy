// Tiny in-memory state. Nothing sensitive: no credentials live in the renderer.
const state = {
  settings: {},
  student: null,   // { id, displayName, band, classLevelId, ... }
  teacher: false,  // only a flag; the real session lives in the main process
};
const listeners = new Set();

export function get() { return state; }
export function set(patch) { Object.assign(state, patch); listeners.forEach((f) => f(state)); }
export function subscribe(f) { listeners.add(f); return () => listeners.delete(f); }
