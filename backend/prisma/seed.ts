import { existsSync } from 'fs';
if (existsSync('.env')) process.loadEnvFile('.env');
/** Demo data for local development. In production it needs DEMO=true. */
async function main() {
  const { env } = await import('../src/app.env'); if (env.NODE_ENV === 'production' && !env.DEMO) throw new Error('Demo data needs development or DEMO=true');
  const { PrismaClient } = await import('@prisma/client'); const { hashPassword } = await import('../src/platform/crypto'); const { computeCredit, claimWindow } = await import('../src/rules/credit');
  const db = new PrismaClient(); if (await db.user.findUnique({ where: { email: 'owner@demo.test' } })) { console.log('Demo data already exists'); return db.$disconnect(); }
  const passwordHash = await hashPassword('demo-password-1');
  const org = await db.organization.create({ data: { name: 'Platte Valley Tax (demo)', planUntil: new Date(Date.now() + 200 * 86_400_000) } });
  const owner = await db.user.create({ data: { email: 'owner@demo.test', name: 'Dana Demo', role: 'HOMEOWNER', passwordHash } });
  const cpa = await db.user.create({ data: { email: 'cpa@demo.test', name: 'Chris Demo', role: 'CPA', orgId: org.id, passwordHash } });
  await db.user.create({ data: { email: 'admin@demo.test', name: 'Admin Demo', role: 'SYSTEM_ADMIN', passwordHash } });
  const add = async (ownerId: string, first: string, last: string, taxYear: number, filed: string | undefined, school: number, college: number, clientId?: string) => {
    const e = computeCredit(taxYear, [{ propertyTaxYear: taxYear - 1, countyNumber: 28, parcelId: String(100000000 + Math.floor(school * 7 + college)), schoolTax: school, collegeTax: college }]), w = claimWindow(taxYear, filed, new Date().toISOString().slice(0, 10));
    await db.filing.create({ data: { ownerId, orgId: clientId ? org.id : null, clientId, taxYear, formType: w.formType, originalFiledOn: filed, claimBy: w.claimBy, taxpayerName: `${first} ${last}`, taxpayer: { firstName: first, lastName: last, address: '100 Demo St', city: 'Omaha', state: 'NE', zip: '68102' }, lines: e.lines, schoolCredit: e.schoolCredit, collegeCredit: e.collegeCredit, totalCredit: e.totalCredit, rulesVersion: e.rulesVersion } });
  };
  await add(owner.id, 'Dana', 'Demo', 2023, '2024-03-20', 2410, 212); await add(owner.id, 'Dana', 'Demo', 2025, undefined, 0, 228);
  for (const [f, l, y, d, s, k] of [['Ana', 'Ruiz', 2023, '2024-02-11', 3120, 288], ['Bo', 'Lindgren', 2023, '2024-04-15', 1875, 160], ['Cy', 'Okafor', 2025, undefined, 0, 341], ['Di', 'Novak', 2024, '2025-04-01', 0, 199]] as const) { const cl = await db.cpaClient.create({ data: { orgId: org.id, name: `${f} ${l}` } }); await add(cpa.id, f, l, y, d, s, k, cl.id); }
  console.log('Demo accounts: owner@demo.test, cpa@demo.test, admin@demo.test. Password: demo-password-1'); await db.$disconnect();
}
main().catch((e) => { console.error(e.message); process.exit(1); });
