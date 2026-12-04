// Small fetch wrapper. The login token lives in sessionStorage so each browser
// tab/window can be a different person (admin, teacher, student side by side).
const KEY = 'tt.session';

export function getSession() {
  try { return JSON.parse(sessionStorage.getItem(KEY) || 'null'); } catch { return null; }
}
export function setSession(s) {
  if (s) sessionStorage.setItem(KEY, JSON.stringify(s));
  else sessionStorage.removeItem(KEY);
}

export class ApiError extends Error {
  constructor(status, message, body) { super(message); this.status = status; this.body = body; }
}

export async function api(path, { method = 'GET', body, signal } = {}) {
  const s = getSession();
  const res = await fetch(`/api${path}`, {
    method,
    signal,
    headers: {
      ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...(s?.token ? { Authorization: `Bearer ${s.token}` } : {})
    },
    body: body !== undefined ? JSON.stringify(body) : undefined
  });
  let json = null;
  try { json = await res.json(); } catch { /* empty */ }
  if (res.status === 401 && s) {
    setSession(null);
    window.dispatchEvent(new Event('tt:logout'));
  }
  if (!res.ok || (json && json.success === false)) {
    throw new ApiError(res.status, json?.message || `Request failed (${res.status})`, json);
  }
  return json && 'data' in json ? json.data : json;
}

export const get = (p, o) => api(p, o);
export const post = (p, body) => api(p, { method: 'POST', body: body ?? {} });
export const del = p => api(p, { method: 'DELETE' });
