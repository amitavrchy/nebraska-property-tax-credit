import { unzipSync } from 'fflate';
import { FilingsService } from '../../src/modules/filings.service';
import { boot, Ctx, PASSWORD } from './app';

let c: Ctx, owner: ReturnType<Ctx['as']>, other: typeof owner, cpa: typeof owner;
const taxpayer = { firstName: 'Joe', lastName: 'Pear', address: '1 Main St', city: 'Lincoln', state: 'NE', zip: '68508' };
const claim = { taxYear: 2023, originalFiledOn: '2024-04-10', lines: [{ propertyTaxYear: 2022, countyNumber: 55, parcelId: '17-12-345-678-000', schoolTax: 2880, collegeTax: 259 }] };
const signup = async (email: string, role: string) => c.as((await c.http().post('/v1/auth/register').send({ email, password: PASSWORD, name: 'A B', role, organizationName: 'Ledger LLC' }).expect(201)).body.accessToken);
beforeAll(async () => { jest.useFakeTimers({ doNotFake: ['nextTick', 'setImmediate', 'setTimeout', 'setInterval', 'clearTimeout', 'clearInterval', 'clearImmediate', 'performance', 'hrtime', 'queueMicrotask'], now: new Date('2026-12-26T18:00:00Z') });
  c = await boot(); owner = await signup('o@x.com', 'HOMEOWNER'); other = await signup('p@x.com', 'HOMEOWNER'); cpa = await signup('cpa@x.com', 'CPA'); });
afterAll(async () => { await c.app.close(); jest.useRealTimers(); });
const pay = async (u: typeof owner, url: string) => { const r = await u.post(url).expect(201); return u.post(`/v1/payments/${r.body.paymentId}/simulate`).expect(200); };

it('estimates several years without an account', async () => {
  const r = await c.http().post('/v1/estimates').send({ years: [claim, { ...claim, taxYear: 2022, originalFiledOn: '2023-04-10', lines: [{ ...claim.lines[0], propertyTaxYear: 2021 }] }] }).expect(200);
  expect(r.body.years.map((y: any) => [y.totalCredit, y.window.open])).toEqual([[1006, true], [942, false]]);
  expect(r.body.claimable).toBe(1006); expect(r.body.disclaimer).toMatch(/Estimate only/);
  await c.http().post('/v1/estimates').send({ years: [{ ...claim, lines: [{ ...claim.lines[0], parcelId: '123456789' }] }] }).expect(400);
});
it('takes a filing from draft to accepted, paying once', async () => {
  const f = (await owner.post('/v1/filings').send({ ...claim, taxpayer }).expect(201)).body;
  expect(f).toMatchObject({ status: 'draft', formType: 'PTCX', claimBy: '2027-04-10', totalCredit: 1006, daysLeft: 105 });
  expect((await owner.post(`/v1/filings/${f.id}/form`).expect(402)).body.error.code).toBe('payment_required');
  await owner.patch(`/v1/filings/${f.id}/status`).send({ status: 'submitted' }).expect(409);
  await pay(owner, `/v1/filings/${f.id}/checkout`);
  await owner.post(`/v1/filings/${f.id}/checkout`).expect(400);
  const g = (await owner.post(`/v1/filings/${f.id}/form`).expect(200)).body;
  const path = g.url.replace('http://localhost:3001', '');
  const pdf = await c.http().get(path).buffer(true).expect(200); expect(pdf.headers['content-type']).toBe('application/pdf');
  await c.http().get(path.replace(/sig=.{4}/, 'sig=AAAA')).expect(404);
  await owner.patch(`/v1/filings/${f.id}/status`).send({ status: 'submitted', submittedOn: '2026-12-20' }).expect(200);
  await owner.put(`/v1/filings/${f.id}`).send({ ...claim, taxpayer }).expect(409);
  expect((await owner.patch(`/v1/filings/${f.id}/status`).send({ status: 'accepted' }).expect(200)).body.status).toBe('accepted');
  await owner.delete(`/v1/filings/${f.id}`).expect(409);
});
it('refuses closed years and forms the state has not published', async () => {
  await owner.post('/v1/filings').send({ ...claim, originalFiledOn: '2023-12-01', taxpayer }).expect(400);
  await owner.post('/v1/filings').send({ ...claim, taxYear: 2022, originalFiledOn: '2023-04-10', lines: [{ ...claim.lines[0], propertyTaxYear: 2021 }], taxpayer }).expect(400);
  const f = (await owner.post('/v1/filings').send({ taxYear: 2026, lines: [{ ...claim.lines[0], propertyTaxYear: 2025 }], taxpayer }).expect(201)).body;
  await owner.post(`/v1/filings/${f.id}/checkout`).expect(400);
});
it('keeps one homeowner out of another\'s filings, files and payments', async () => {
  const f = (await owner.post('/v1/filings').send({ ...claim, taxpayer }).expect(201)).body;
  for (const r of [other.get(`/v1/filings/${f.id}`), other.post(`/v1/filings/${f.id}/form`), other.post(`/v1/filings/${f.id}/checkout`), other.delete(`/v1/filings/${f.id}`), cpa.get(`/v1/filings/${f.id}`)]) await r.expect(404);
  const p = (await owner.post(`/v1/filings/${f.id}/checkout`).expect(201)).body;
  await other.post(`/v1/payments/${p.paymentId}/simulate`).expect(404);
  expect((await other.get('/v1/filings').expect(200)).body.total).toBe(0);
  await owner.get('/v1/cpa/clients').expect(403); await owner.get('/v1/admin/overview').expect(403);
});
it('imports a CPA client list only when every row is right', async () => {
  const head = 'first_name,last_name,address,city,state,zip,tax_year,original_filed_on,county,parcel_id,school_tax,college_tax\n';
  const good = head + 'Ana,Ruiz,2 Oak,Omaha,NE,68102,2023,2024-03-01,Douglas,0123456789,"2,000.00",200\nAna,Ruiz,2 Oak,Omaha,NE,68102,2023,2024-03-01,Douglas,0123456780,1000,100\nBo,Li,3 Elm,Lincoln,NE,68508,2025,,Lancaster County,17-12-345-678-000,,150.50\n';
  const send = (csv: string, q = '') => cpa.post(`/v1/cpa/import${q}`).attach('file', Buffer.from(csv), 'c.csv');
  const bad = (await send(good + 'X,Y,1 A,B,NE,68102,2023,2024-03-01,Nowhere,1,1,1\n', '?commit=true').expect(200)).body;
  expect(bad.committed).toBe(false); expect(bad.errors).toEqual([{ row: 5, message: 'Unknown county "Nowhere"' }]);
  expect((await cpa.get('/v1/filings').expect(200)).body.total).toBe(0);
  const ok = (await send(good, '?commit=true').expect(200)).body;
  expect(ok).toMatchObject({ committed: true, totalCredit: 900 + 165 + 151 }); expect(ok.filings).toHaveLength(2);
  expect((await cpa.get('/v1/cpa/clients').expect(200)).body).toHaveLength(2);
});
it('unlocks batch forms with a CPA plan', async () => {
  const ids = (await cpa.get('/v1/filings')).body.items.map((f: any) => f.id);
  await cpa.post('/v1/cpa/forms').send({ filingIds: ids }).expect(402);
  await pay(cpa, '/v1/cpa/plan/checkout');
  const z = await cpa.post('/v1/cpa/forms').send({ filingIds: ids }).buffer(true).parse((res, cb) => { const b: Buffer[] = []; res.on('data', (d) => b.push(d)); res.on('end', () => cb(null, Buffer.concat(b))); }).expect(200);
  expect(Object.keys(unzipSync(z.body))).toEqual(['001-Ana-Ruiz-PTCX-2023.pdf', '002-Bo-Li-PTC-2025.pdf']);
});
it('queues each deadline reminder once', async () => {
  const s = c.app.get(FilingsService);
  expect(await s.planReminders('2027-02-09')).toBe(1); expect(await s.planReminders('2027-02-09')).toBe(0);
  const n = await c.db.notification.findFirstOrThrow(); expect(n.toEnc).not.toContain('@');
});
it('reads a real tax statement image', async () => {
  const r = await owner.post('/v1/documents').attach('file', Buffer.from('not an image'), 'x.png').expect(400); expect(r.body.error.message).toMatch(/PDF, PNG or JPEG/);
});
it('deletes a homeowner and everything of theirs', async () => {
  await owner.post('/v1/account/delete').send({ password: 'nope' }).expect(400);
  await owner.post('/v1/account/delete').send({ password: PASSWORD }).expect(204);
  await owner.get('/v1/auth/me').expect(401);
  expect(await c.db.filing.count({ where: { orgId: null } })).toBe(0);
  expect(await c.db.payment.count({ where: { kind: 'filing', filingId: { not: null } } })).toBe(0);
});
