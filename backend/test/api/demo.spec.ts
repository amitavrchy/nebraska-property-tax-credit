process.env.DEMO = 'true';
import { boot, Ctx } from './app';
import { DEMO_ACCOUNTS } from '../../src/app.roles';
import { baseEnv, checkBase, parseEnv } from '../../src/platform/env';
let c: Ctx; beforeAll(async () => { c = await boot(); }); afterAll(() => c.app.close());
const { role, email, label } = DEMO_ACCOUNTS[0];

describe('demo sign-in', () => {
  it('lists the doors without the email addresses', async () => {
    const r = await c.http().get('/v1/demo').expect(200);
    expect(r.body.on).toBe(true); expect(r.body.accounts[0]).toMatchObject({ role, label }); expect(JSON.stringify(r.body)).not.toContain('@');
  });
  it('says so when the demo data is missing', async () => { await c.http().post('/v1/demo').send({ role }).expect(404); });
  it('opens only the made-up accounts, even after a visitor disabled one', async () => {
    const u = await c.db.user.create({ data: { email, name: 'Demo', role, disabledAt: new Date() } });
    const real = await c.db.user.create({ data: { email: 'real@example.com', name: 'Real', role: 'SYSTEM_ADMIN' } });
    const r = await c.http().post('/v1/demo').send({ role }).expect(200);
    expect(r.body.user.id).toBe(u.id); expect(String(r.headers['set-cookie'])).toMatch(/HttpOnly/);
    await c.as(r.body.accessToken).get('/v1/auth/me').expect(200);
    for (const body of [{ role: 'NOPE' }, { role, email: real.email }, {}]) await c.http().post('/v1/demo').send(body).expect(400);
  });
  it('gives phones the refresh token in the body', async () => {
    const r = await c.http().post('/v1/demo').set('X-Client', 'mobile').send({ role }).expect(200);
    expect(r.body.refreshToken).toBeTruthy();
  });
});
describe('demo settings', () => {
  const read = (over: Record<string, string>) => parseEnv(baseEnv.superRefine(checkBase), { ...process.env, DEMO: 'false', ...over });
  it('never runs beside accounts that can spend money or write to people', () => {
    expect(() => read({ DEMO: 'true', TWILIO_ACCOUNT_SID: 'x' })).toThrow('TWILIO_ACCOUNT_SID: must be empty when DEMO=true');
    expect(() => read({ TWILIO_ACCOUNT_SID: 'x' })).not.toThrow();
  });
  it('wants every storage setting once a bucket is named', () => { expect(() => read({ S3_BUCKET: 'b' })).toThrow('S3_ENDPOINT'); });
});
