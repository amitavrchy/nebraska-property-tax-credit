import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it } from 'vitest';
import { fakeApi, open, person, reply } from './fake';

const demo = { on: true, accounts: [{ role: 'SYSTEM_ADMIN', label: 'The site admin', about: 'Everything' }] };
it('opens a made-up account with one click and says the data is made up', async () => {
  const calls = fakeApi({ 'GET /v1/demo': demo, 'POST /v1/demo': () => reply(200, { accessToken: 't1', user: person('SYSTEM_ADMIN') }) });
  open('/login');
  expect(await screen.findByText(/This is a demo/)).toBeInTheDocument();
  await userEvent.click(await screen.findByRole('button', { name: 'Open as the site admin' }));
  await waitFor(() => expect(screen.queryByRole('heading', { name: 'Sign in' })).toBeNull());
  expect(calls.find((c) => c.method === 'POST' && c.path === '/v1/demo')!.body).toEqual({ role: 'SYSTEM_ADMIN' });
});
it('shows no demo doors when the API has none', async () => {
  fakeApi({ 'GET /v1/demo': { on: false, accounts: [] } }); open('/login');
  expect(await screen.findByRole('heading', { name: 'Sign in' })).toBeInTheDocument();
  expect(screen.queryByText(/demo/i)).toBeNull(); expect(screen.queryByRole('button', { name: /Open/ })).toBeNull();
});
it('tells visitors it is a portfolio project', async () => { fakeApi({}); open('/about'); expect(await screen.findByText(/portfolio project, not a running service/)).toBeInTheDocument(); });
