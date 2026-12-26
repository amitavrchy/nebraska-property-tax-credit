import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it } from 'vitest';
import { amount, checkLine, newLine, wholeDollars } from '../src/data';
import { fakeApi, open, person, reply } from './fake';

const YEAR = { schoolRate: 0.3, collegeRate: 0.55, forms: { PTC: true, PTCX: true }, status: 'published', source: '#' };
const RULES = { version: 'x', taxYears: [{ year: 2023, ...YEAR }, { year: 2025, ...YEAR, schoolRate: null, collegeRate: 1 }], billCredits: { taxYear: 2026, perHundredThousand: 118.87, perHundredThousandAgland: 1, source: '#' }, homestead: { tableYear: 2026, source: '#', guide: '#' }, fees: { filingCents: 1900, cpaPlanCents: 49900 }, lookupTool: '#' };
const base = { 'GET /v1/rules': RULES, 'GET /v1/counties': [{ number: 55, name: 'Lancaster' }, { number: 28, name: 'Douglas' }] };
const FILING = { id: 'f1', ownerId: 'o', clientId: null, taxYear: 2023, formType: 'PTCX', taxpayerName: 'Joe Pear', taxpayer: { firstName: 'Joe', lastName: 'Pear', address: '1 St', city: 'Omaha', state: 'NE', zip: '68102' }, originalFiledOn: '2024-04-10', claimBy: '2027-04-10', lines: [], schoolCredit: 900, collegeCredit: 495, totalCredit: 1395, status: 'draft', submittedOn: null, submissionNote: null, formFileId: null, paidAt: null, window: { formType: 'PTCX', claimBy: '2027-04-10', open: true, formAvailable: true, note: '' }, daysLeft: 105, disclaimer: 'Estimate only.' };

it('reads amounts and rounds the way the state form does', () => {
  expect(amount('$1,234.50')).toBe(1234.5); expect(amount('')).toBeNaN(); expect(amount('-5')).toBeNaN(); expect(wholeDollars(495.5)).toBe(496); expect(wholeDollars(0.49)).toBe(0);
  expect(checkLine(newLine('2023', { countyNumber: '55', parcelId: '123456789', collegeTax: '1' }), false)).toHaveProperty('parcelId');
  expect(checkLine(newLine('2023', { countyNumber: '55', parcelId: '17-12-345-678-000', collegeTax: '1' }), false)).toEqual({});
});
it('updates the calculator as numbers change and never offers a school credit for 2025', async () => {
  fakeApi(base); open('/');
  const school = await screen.findByLabelText(/School district/);
  await userEvent.clear(school); await userEvent.type(school, '3000');
  await userEvent.clear(screen.getByLabelText(/Community college/)); await userEvent.type(screen.getByLabelText(/Community college/), '900');
  expect(screen.getByText('$1,395')).toBeInTheDocument(); expect(screen.getByText('55% comes back')).toBeInTheDocument();
  await userEvent.selectOptions(screen.getByLabelText('Taxes paid in'), '2025');
  expect(screen.queryByLabelText(/School district/)).toBeNull(); expect(screen.getByText('$900')).toBeInTheDocument();
});
it('says what is missing instead of sending an incomplete claim', async () => {
  const calls = fakeApi(base, person('HOMEOWNER')); open('/filings/new');
  await userEvent.click(await screen.findByRole('button', { name: 'Save this claim' }));
  expect(screen.getByLabelText(/^County/)).toBeInvalid(); expect(screen.getByLabelText(/^County/)).toHaveAccessibleDescription(/Choose a county/); expect(screen.getByText('Enter a street address')).toBeInTheDocument();
  expect(calls.some((c) => c.method === 'POST' && c.path === '/v1/filings')).toBe(false);
});
it('offers payment first, and shows an error if checkout fails', async () => {
  fakeApi({ ...base, 'GET /v1/filings/f1': FILING, 'POST /v1/filings/f1/checkout': () => reply(400, { error: { code: 'x', message: 'The payment provider is not available. Try again shortly.' } }) }, person('HOMEOWNER')); open('/filings/f1');
  await userEvent.click(await screen.findByRole('button', { name: 'Continue to payment' }));
  expect(await screen.findByText(/payment provider is not available/)).toBeInTheDocument();
});
it('keeps homeowners out of the CPA screens', async () => { fakeApi({ ...base, 'GET /v1/filings': { items: [], total: 0 } }, person('HOMEOWNER')); open('/cpa'); expect(await screen.findByText('No claims yet')).toBeInTheDocument(); });
