import { PDFDocument } from 'pdf-lib';
import { verifyStripe } from '../../src/modules/payments';
import { csvCell } from '../../src/platform/csv';
import { addYears } from '../../src/platform/dates';
import { claimWindow, computeCredit, normalizeParcel, wholeDollars } from '../../src/rules/credit';
import { fillForm } from '../../src/rules/form-pdf';
import { applicationYear, screenHomestead } from '../../src/rules/homestead';
import { readStatement } from '../../src/rules/statement';
import { createHmac } from 'crypto';

const L = (propertyTaxYear: number, parcelId: string, schoolTax: number, collegeTax: number, countyNumber = 55) => ({ propertyTaxYear, parcelId, schoolTax, collegeTax, countyNumber });
/** "Joe Pear", the worked example printed in the state's own instructions. */
const joe = (y: number) => [L(y - 1, '17-12-345-678-000', 2880, 259), L(y, '17-12-345-678-000', 3050, 275), L(y - 1, '17-87-654-321-000', 1325, 119), L(y, '17-87-654-321-000', 2745, 247)];
const who = { firstName: 'Joe', lastName: 'Pear', address: '1 Main St', city: 'Lincoln', state: 'NE', zip: '68508' };

describe('credit', () => {
  it('matches the state example for 2023: 30% school, 55% college', () => {
    expect(computeCredit(2023, joe(2023))).toMatchObject({ schoolTotal: 10000, collegeTotal: 900, schoolCredit: 3000, collegeCredit: 495, totalCredit: 3495 });
  });
  it('gives college tax only from 2024, and says school tax was ignored', () => {
    expect(computeCredit(2025, joe(2025))).toMatchObject({ schoolCredit: 0, collegeCredit: 900, totalCredit: 900, ignoredSchoolTax: true });
  });
  it('uses 30% for both in 2022 and marks 2026 as preliminary', () => {
    expect(computeCredit(2022, joe(2022)).totalCredit).toBe(3270);
    expect(computeCredit(2026, joe(2026)).preliminary).toBe(true);
  });
  it('rounds 50 cents up, as the form says', () => { expect([259.49, 259.5, 0.005, 1.005].map(wholeDollars)).toEqual([259, 260, 0, 1]); });
  it('checks parcels, repeats and years', () => {
    expect(normalizeParcel(55, '1712345678000')).toBe('17-12-345-678-000');
    expect(normalizeParcel(28, '0123456789')).toBe('0123456789');
    expect(() => normalizeParcel(28, '12-345')).toThrow(/9 or 10/);
    expect(() => computeCredit(2023, [joe(2023)[0], joe(2023)[0]])).toThrow(/twice/);
    expect(() => computeCredit(2023, [L(2024, '17-12-345-678-000', 1, 1)])).toThrow(/cannot be for/);
    expect(() => computeCredit(2021, joe(2021))).toThrow(/not supported/);
  });
});
describe('claim window', () => {
  it('is three years from the filing date, last day included', () => {
    expect(claimWindow(2023, '2024-04-15', '2027-04-15')).toMatchObject({ formType: 'PTCX', claimBy: '2027-04-15', open: true });
    expect(claimWindow(2023, '2024-04-15', '2027-04-16').open).toBe(false);
    expect(addYears('2024-02-29', 3)).toBe('2027-02-28');
  });
  it('never invents a deadline for a return that was not filed', () => { expect(claimWindow(2023, null, '2026-12-26')).toMatchObject({ formType: 'PTC', claimBy: null }); });
  it('refuses impossible dates', () => { expect(() => claimWindow(2023, '2023-04-15', '2026-12-26')).toThrow(); expect(() => claimWindow(2023, '2024-02-30', '2026-12-26')).toThrow(); });
});
describe('homestead', () => {
  const base = { category: 'age65' as const, birthDate: '1950-05-05', filingStatus: 'single' as const, countyNumber: 28, homeValue: 200000, ownerOccupied: true };
  const run = (o: object, today = '2026-03-01') => screenHomestead({ ...base, ...o } as any, today);
  it('follows the income table at its exact edges', () => {
    expect(run({ householdIncome: 37000.99 }).reliefPercent).toBe(100);
    expect(run({ householdIncome: 37001 }).reliefPercent).toBe(90);
    expect(run({ householdIncome: 54300.99 }).reliefPercent).toBe(10);
    expect(run({ householdIncome: 54301 }).outcome).toBe('unlikely');
    expect(run({ category: 'physical_disability', householdIncome: 54301 }).reliefPercent).toBe(30);
  });
  it('subtracts medical costs above 4% of income', () => { expect(run({ householdIncome: 40000, medicalExpenses: 4600 }).reliefPercent).toBe(100); });
  it('requires turning 65 before January 1', () => { expect(run({ birthDate: '1961-01-01', householdIncome: 1 }).outcome).toBe('unlikely'); expect(run({ birthDate: '1960-12-31', householdIncome: 1 }).outcome).toBe('likely'); });
  it('reduces, then removes, the exemption above the county value limit', () => {
    const max = 604564;
    const at = run({ householdIncome: 1, homeValue: max, annualTax: 10000 }), over = run({ householdIncome: 1, homeValue: max + 5000, annualTax: 10000 });
    expect(at.estimatedSavings).toBe(5000); expect(over.estimatedSavings! / at.estimatedSavings!).toBeCloseTo(0.8, 1);
    expect(run({ householdIncome: 1, homeValue: max + 20000 }).outcome).toBe('unlikely');
  });
  it('asks for what is missing and rolls to next year after June 30', () => {
    expect(run({ householdIncome: undefined })).toMatchObject({ outcome: 'need_more_info', missing: ['Household income'] });
    expect([applicationYear('2026-06-30'), applicationYear('2026-07-01')]).toEqual([2026, 2027]);
    expect(run({ householdIncome: 1 }, '2026-12-26').preliminary).toBe(true);
  });
  it('has no income test for a 100% disabled veteran', () => { expect(run({ category: 'veteran_100', householdIncome: 900000 }).outcome).toBe('likely'); });
});
describe('official forms', () => {
  it.each([['PTC', 2023], ['PTC', 2024], ['PTC', 2025], ['PTCX', 2022], ['PTCX', 2023], ['PTCX', 2024], ['PTCX', 2025]] as const)('fills every value on %s %i and leaves the SSN blank', async (type, year) => {
    const c = computeCredit(year, joe(year));
    const form = (await PDFDocument.load(await fillForm(type, c, { ...who, spouseFirstName: 'Ann' }))).getForm();
    const all = form.getFields().filter((f) => f.constructor.name === 'PDFTextField').map((f) => [f.getName(), form.getTextField(f.getName()).getText()] as const);
    const values = all.map(([, v]) => v).filter(Boolean);
    expect(values.filter((v) => v === '17-12-345-678-000')).toHaveLength(2);
    expect(form.getTextField('1').getText()).toBe((year < 2024 ? c.schoolCredit : c.collegeCredit).toLocaleString('en-US'));
    expect(values).toContain(c.collegeTotal.toLocaleString('en-US'));
    expect(all.filter(([n, v]) => /Social Security/.test(n) && v)).toEqual([]);
  });
  it('adds a schedule page when parcels outgrow the form', async () => {
    const many = Array.from({ length: 60 }, (_, i) => L(2024, String(100000000 + i), 0, 10, 28));
    const pdf = await PDFDocument.load(await fillForm('PTC', computeCredit(2025, many), who));
    expect(pdf.getPageCount()).toBe(5);
  });
});
describe('helpers', () => {
  it('reads a tax statement and skips bonds', () => {
    const t = 'LANCASTER COUNTY 2024 REAL ESTATE TAX STATEMENT\nParcel ID 17-12-345-678-000\nLincoln School Bond 410.00\nLincoln Public School Dist 1 2,880.12\nSoutheast Community College 259.40';
    expect(readStatement(t)).toEqual({ countyNumber: 55, parcelId: '17-12-345-678-000', propertyTaxYear: 2024, schoolTax: 2880.12, collegeTax: 259.4 });
    expect(readStatement('blurry')).toEqual({ countyNumber: null, parcelId: null, propertyTaxYear: null, schoolTax: null, collegeTax: null });
  });
  it('defuses spreadsheet formulas', () => { expect(csvCell('=1+1')).toBe("'=1+1"); expect(csvCell('a,"b"')).toBe('"a,""b"""'); expect(csvCell(-5)).toBe('-5'); });
  it('checks Stripe signatures and their age', () => {
    const raw = Buffer.from('{"a":1}'), sig = (t: number) => `t=${t},v1=${createHmac('sha256', 's').update(`${t}.`).update(raw).digest('hex')}`;
    expect(verifyStripe(raw, sig(1000), 's', 1000)).toBe(true);
    expect(verifyStripe(raw, sig(1000), 's', 1400)).toBe(false);
    expect(verifyStripe(Buffer.from('{"a":2}'), sig(1000), 's', 1000)).toBe(false);
  });
});
