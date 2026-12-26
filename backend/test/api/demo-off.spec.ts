import { boot, Ctx } from './app';
import { DEMO_ACCOUNTS } from '../../src/app.roles';
let c: Ctx; beforeAll(async () => { c = await boot(); }); afterAll(() => c.app.close());
it('has no demo doors unless DEMO is on', async () => {
  const { role, email } = DEMO_ACCOUNTS[0];
  await c.db.user.create({ data: { email, name: 'Demo', role } });
  expect((await c.http().get('/v1/demo').expect(200)).body).toEqual({ on: false, accounts: [] });
  await c.http().post('/v1/demo').send({ role }).expect(404);
});
