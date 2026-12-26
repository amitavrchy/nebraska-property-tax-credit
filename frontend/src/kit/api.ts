export const API = (import.meta.env.VITE_API_URL as string | undefined)?.replace(/\/$/, '') ?? '';

export interface User { id: string; email: string | null; name: string; role: string; orgId: string | null; mustChangePassword: boolean; disabledAt: string | null; org: { id: string; name: string } | null }
export interface Session { accessToken: string; user: User }

export class ApiError extends Error {
  constructor(public status: number, public code: string, message: string, public details?: string[], public requestId?: string) { super(message); }
}

// Kept in memory only, so a script injection cannot read it from storage later.
let access: string | null = null;
let onSignedOut: () => void = () => {};
export const setAccess = (t: string | null) => { access = t; };
export const whenSignedOut = (fn: () => void) => { onSignedOut = fn; };

async function send(method: string, path: string, body?: unknown): Promise<Response> {
  const form = body instanceof FormData;
  const init: RequestInit = {
    method, credentials: 'include',
    headers: { ...(access ? { Authorization: `Bearer ${access}` } : {}), ...(body !== undefined && !form ? { 'Content-Type': 'application/json' } : {}) },
    body: body === undefined ? undefined : form ? (body as FormData) : JSON.stringify(body),
  };
  // Only reads are retried: repeating a write could do it twice.
  for (let attempt = 0; ; attempt++) {
    try {
      const r = await fetch(API + path, init);
      if (method === 'GET' && attempt < 2 && [502, 503, 504].includes(r.status)) { drop(r); await wait(300 * 2 ** attempt); continue; }
      return r;
    } catch {
      if (method === 'GET' && attempt < 2) { await wait(300 * 2 ** attempt); continue; }
      throw new ApiError(0, 'offline', 'Cannot reach the server. Check your connection and try again.');
    }
  }
}
/** An answer nobody reads keeps its connection open. */
const drop = (r: Response) => { r.body?.cancel().catch(() => undefined); };
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function fail(r: Response): Promise<never> {
  const e = (await r.json().catch(() => null))?.error;
  const message = r.status === 429 ? 'Too many tries. Wait a minute, then try again.' : r.status >= 500 ? 'The server had a problem. Try again in a moment.' : e?.message;
  throw new ApiError(r.status, e?.code ?? `http_${r.status}`, message ?? 'The request did not work. Try again.', e?.details, e?.requestId);
}

let refreshing: Promise<Session | null> | null = null;
/** One refresh at a time, across tabs too: the server ends the session if a used refresh token comes back. */
export function refresh(): Promise<Session | null> {
  const run = async () => {
    const r = await send('POST', '/v1/auth/refresh', {});
    if (r.status === 401) { drop(r); access = null; return null; }
    if (!r.ok) return fail(r);
    const s = (await r.json()) as Session;
    access = s.accessToken;
    return s;
  };
  refreshing ??= (navigator.locks ? navigator.locks.request('refresh', run) as unknown as Promise<Session | null> : run()).finally(() => { refreshing = null; });
  return refreshing;
}

async function call(method: string, path: string, body?: unknown): Promise<Response> {
  const used = access;
  let r = await send(method, path, body);
  if (r.status === 401 && used) {
    if (access === used && !(await refresh())) { onSignedOut(); return fail(r); }
    r = await send(method, path, body);
  }
  return r.ok ? r : fail(r);
}
async function json<T>(method: string, path: string, body?: unknown): Promise<T> {
  const r = await call(method, path, body);
  return (r.status === 204 ? undefined : await r.json()) as T;
}
export const api = {
  get: <T,>(p: string) => json<T>('GET', p),
  post: <T,>(p: string, b: unknown = {}) => json<T>('POST', p, b),
  put: <T,>(p: string, b: unknown) => json<T>('PUT', p, b),
  patch: <T,>(p: string, b: unknown) => json<T>('PATCH', p, b),
  del: <T = void,>(p: string) => json<T>('DELETE', p),
  upload: <T,>(p: string, file: File, fields: Record<string, string> = {}) => {
    const f = new FormData();
    for (const [k, v] of Object.entries(fields)) f.append(k, v);
    f.append('file', file);
    return json<T>('POST', p, f);
  },
  /** Fetches with the session, then saves. A plain link could not carry the access token. */
  async download(p: string, fallback: string, body?: unknown) {
    const r = await call(body === undefined ? 'GET' : 'POST', p, body);
    const name = /filename="([^"]+)"/.exec(r.headers.get('Content-Disposition') ?? '')?.[1] ?? fallback;
    saveBlob(await r.blob(), name);
  },
};
export function saveBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob), a = document.createElement('a');
  a.href = url; a.download = name; document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}
export const query = (o: Record<string, string | number | undefined | null | false>) => {
  const q = new URLSearchParams(Object.entries(o).filter(([, v]) => v !== undefined && v !== null && v !== '' && v !== false).map(([k, v]) => [k, String(v)]));
  return q.size ? `?${q}` : '';
};
