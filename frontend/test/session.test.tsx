import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { api, ApiError, refresh, setAccess } from '../src/kit/api';
import { fakeApi, open, person, reply } from './fake';

describe('session', () => {
  it('refreshes once for several expired calls and repeats each of them', async () => {
    const calls = fakeApi({ 'GET /v1/thing': (c: any) => (c.auth === 'Bearer t1' ? reply(200, { ok: true }) : reply(401)) }, person('ANY'));
    setAccess('old');
    await expect(Promise.all([api.get('/v1/thing'), api.get('/v1/thing'), api.get('/v1/thing')])).resolves.toHaveLength(3);
    expect(calls.filter((c) => c.path === '/v1/auth/refresh')).toHaveLength(1);
  });
  it('repeats a failed read but never a failed write', async () => {
    let n = 0;
    const calls = fakeApi({ 'GET /v1/flaky': () => (++n < 2 ? reply(503) : reply(200, { n })), 'POST /v1/flaky': () => reply(503) });
    await expect(api.get('/v1/flaky')).resolves.toEqual({ n: 2 });
    await expect(api.post('/v1/flaky')).rejects.toBeInstanceOf(ApiError);
    expect(calls.filter((c) => c.method === 'POST')).toHaveLength(1);
  });
  it('explains a lost connection in plain words', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('Failed to fetch'); }));
    await expect(refresh()).rejects.toThrow('Cannot reach the server');
  });
});
describe('sign in', () => {
  it('checks the fields before calling the API, then shows the API message', async () => {
    const calls = fakeApi({ 'POST /v1/auth/login': () => reply(401, { error: { code: 'http_401', message: 'Email or password is incorrect' } }) });
    open('/login');
    await userEvent.click(await screen.findByRole('button', { name: 'Sign in' }));
    expect(screen.getByLabelText('Email')).toHaveAccessibleDescription('Enter your email address');
    await waitFor(() => expect(screen.getByLabelText('Email')).toHaveFocus());
    expect(calls.some((c) => c.path === '/v1/auth/login')).toBe(false);
    await userEvent.type(screen.getByLabelText('Email'), 'a@example.com');
    await userEvent.type(screen.getByLabelText('Password'), 'wrong');
    await userEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Email or password is incorrect');
  });
  it('sends a signed-out visitor to the sign-in page', async () => {
    fakeApi({}); open('/account');
    expect(await screen.findByRole('heading', { name: 'Sign in' })).toBeInTheDocument();
  });
  it('holds a new team member on the password page', async () => {
    fakeApi({}, person('SYSTEM_ADMIN', { mustChangePassword: true })); open('/home');
    expect(await screen.findByRole('heading', { name: 'Choose your own password' })).toBeInTheDocument();
  });
});
