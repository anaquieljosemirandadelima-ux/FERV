// Registro técnico para diagnóstico: só nome da operação, tempo, resultado e código. Nunca texto, ids ou dados pessoais.
export type DiagEntry = { at: number; what: string; ok: boolean; ms?: number; code?: number | string };
const MAX = 300, entries: DiagEntry[] = [];
const SAFE = /^[a-zA-Z][a-zA-Z0-9_.:-]{0,40}$/;

export function diag(what: string, ok: boolean, ms?: number, code?: number | string) {
  if (!SAFE.test(what)) return;
  const c = typeof code === 'number' ? code : typeof code === 'string' && SAFE.test(code) ? code : undefined;
  entries.push({ at: Date.now(), what, ok, ...(ms !== undefined ? { ms: Math.round(ms) } : {}), ...(c !== undefined ? { code: c } : {}) });
  if (entries.length > MAX) entries.splice(0, entries.length - MAX);
}
export const diagEntries = () => entries.slice();
export function diagText() {
  return entries.map((e) => new Date(e.at).toISOString().slice(11, 19) + ' ' + e.what + ' ' + (e.ok ? 'ok' : 'FALHA') + (e.ms !== undefined ? ' ' + e.ms + 'ms' : '') + (e.code !== undefined ? ' [' + e.code + ']' : '')).join('\n');
}
