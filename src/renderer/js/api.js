// Unwraps the { ok, data | error } envelope. Views catch ApiError and show t(messageKey).
export class ApiError extends Error {
  constructor(error) { super(error.messageKey); this.code = error.code; this.messageKey = error.messageKey; this.details = error.details; }
}

export async function unwrap(promise) {
  const r = await promise;
  if (!r || r.ok !== true) throw new ApiError((r && r.error) || { code: 'INTERNAL', messageKey: 'error.internal' });
  return r.data;
}

export const api = new Proxy({}, {
  get: (_, ns) => new Proxy({}, { get: (__, name) => (input) => unwrap(window.api[ns][name](input)) }),
});
