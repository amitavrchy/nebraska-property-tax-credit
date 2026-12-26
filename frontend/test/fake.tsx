import { render } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { vi } from 'vitest';
import App from '../src/App';

export interface Call { method: string; path: string; body: any; auth: string | null }
type Answer = unknown | ((c: Call) => { status: number; body?: unknown } | undefined);
export const reply = (status: number, body?: unknown) => ({ status, body });
export const person = (role: string, over = {}) => ({ id: '00000000-0000-4000-8000-000000000001', email: 'a@example.com', name: 'Ada', role, orgId: null, mustChangePassword: false, disabledAt: null, org: null, ...over });

/** Stands in for the API. Keys look like "GET /v1/filings". A function may return any status. */
export function fakeApi(routes: Record<string, Answer>, user?: ReturnType<typeof person>) {
  const calls: Call[] = [];
  vi.stubGlobal('fetch', vi.fn(async (url: string, init: RequestInit = {}) => {
    const u = new URL(url), h = new Headers(init.headers), c: Call = { method: init.method ?? 'GET', path: u.pathname + u.search, body: typeof init.body === 'string' ? JSON.parse(init.body) : init.body, auth: h.get('authorization') };
    calls.push(c);
    const hit = routes[`${c.method} ${c.path}`] ?? routes[`${c.method} ${u.pathname}`];
    let r: { status: number; body?: unknown } | undefined;
    if (typeof hit === 'function') r = (hit as (c: Call) => typeof r)(c); else if (hit !== undefined) r = { status: 200, body: hit };
    r ??= u.pathname === '/v1/auth/refresh' ? user ? { status: 200, body: { accessToken: 't1', user } } : { status: 401, body: { error: { code: 'http_401', message: 'Sign in to continue' } } } : { status: 404, body: { error: { code: 'not_found', message: `No fake for ${c.method} ${c.path}` } } };
    return new Response(r.status === 204 ? null : JSON.stringify(r.body ?? {}), { status: r.status, headers: { 'Content-Type': 'application/json' } });
  }));
  return calls;
}
export const open = (path: string) => render(<MemoryRouter initialEntries={[path]} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}><App /></MemoryRouter>);
