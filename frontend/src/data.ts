import { useEffect, useState } from 'react';
import { api } from './kit/api';
import type { County, Draft, DraftLine, Filing, FilingState, Line, Rules } from './types';
import type { Tone } from './kit/ui';

// Rules and counties never change while the page is open, so one request serves every screen.
let ruleReq: Promise<Rules> | undefined, countyReq: Promise<County[]> | undefined;
const once = <T,>(p: Promise<T>, clear: () => void) => { p.catch(clear); return p; };
export const loadRules = () => (ruleReq ??= once(api.get<Rules>('/v1/rules'), () => { ruleReq = undefined; }));
export const loadCounties = () => (countyReq ??= once(api.get<County[]>('/v1/counties'), () => { countyReq = undefined; }));
export function useCounties() { const [c, set] = useState<County[]>([]); useEffect(() => { let on = true; loadCounties().then((x) => { if (on) set(x); }, () => undefined); return () => { on = false; }; }, []); return c; }

export const TINTS = ['var(--plat-yellow)', 'var(--plat-green)', 'var(--plat-pink)', 'var(--plat-blue)'];
export const yearTint = (y: number) => TINTS[y % 4];
export const STATUS: Record<FilingState, [Tone, string]> = { draft: ['neutral', 'Draft'], ready: ['info', 'Form ready to send'], submitted: ['warn', 'Sent, waiting on the state'], accepted: ['good', 'Accepted'], rejected: ['bad', 'Returned by the state'] };

export const amount = (v: string) => { const n = Number(v.replace(/[$,\s]/g, '')); return v.trim() === '' || !Number.isFinite(n) || n < 0 ? NaN : Math.round(n * 100) / 100; };
/** Same rounding as the state form: 50 cents and up goes to the next dollar. */
export const wholeDollars = (n: number) => Math.floor(Math.round(n * 100) / 100 + 0.5);

export const newLine = (year: string, over: Partial<DraftLine> = {}): DraftLine => ({ key: crypto.randomUUID(), propertyTaxYear: year ? String(Number(year) - 1) : '', countyNumber: '', parcelId: '', schoolTax: '', collegeTax: '', ...over });
export const newDraft = (over: Partial<Draft> = {}): Draft => ({ taxYear: '2023', filed: '', originalFiledOn: '', lines: [newLine(over.taxYear ?? '2023')], taxpayer: { firstName: '', lastName: '', spouseFirstName: '', spouseLastName: '', address: '', city: '', state: 'NE', zip: '' }, ...over });
export const draftFrom = (f: Filing): Draft => ({ taxYear: String(f.taxYear), filed: f.originalFiledOn ? 'yes' : 'no', originalFiledOn: f.originalFiledOn ?? '', clientId: f.clientId ?? undefined, taxpayer: { spouseFirstName: '', spouseLastName: '', ...f.taxpayer },
  lines: f.lines.map((l) => ({ key: crypto.randomUUID(), propertyTaxYear: String(l.propertyTaxYear), countyNumber: String(l.countyNumber), parcelId: l.parcelId, schoolTax: String(l.schoolTax), collegeTax: String(l.collegeTax) })) });

export const toLine = (l: DraftLine, school: boolean): Line => ({ propertyTaxYear: Number(l.propertyTaxYear), countyNumber: Number(l.countyNumber), parcelId: l.parcelId.trim(), schoolTax: school ? amount(l.schoolTax) : 0, collegeTax: amount(l.collegeTax) });
export function payload(d: Draft, school: boolean) {
  const t = Object.fromEntries(Object.entries(d.taxpayer).map(([k, v]) => [k, v?.trim()]).filter(([, v]) => v));
  return { taxYear: Number(d.taxYear), ...(d.filed === 'yes' ? { originalFiledOn: d.originalFiledOn } : {}), lines: d.lines.map((l) => toLine(l, school)), taxpayer: { ...t, state: (d.taxpayer.state || 'NE').toUpperCase() }, ...(d.clientId ? { clientId: d.clientId } : {}) };
}
export type DraftErrors = Record<string, string>;
export function checkLine(l: DraftLine, school: boolean, at = ''): DraftErrors {
  const e: DraftErrors = {}, digits = l.parcelId.replace(/\D/g, '');
  if (!l.countyNumber) e[`${at}countyNumber`] = 'Choose a county';
  if (l.countyNumber === '55' ? digits.length !== 13 : !/^\d{9,10}$/.test(l.parcelId.replace(/[\s-]/g, ''))) e[`${at}parcelId`] = l.countyNumber === '55' ? 'Lancaster parcel IDs look like 17-12-345-678-000' : 'Enter the 9 or 10 digit parcel ID';
  if (school && Number.isNaN(amount(l.schoolTax))) e[`${at}schoolTax`] = 'Enter an amount, or 0';
  if (Number.isNaN(amount(l.collegeTax))) e[`${at}collegeTax`] = 'Enter an amount, or 0';
  return e;
}
export function checkDraft(d: Draft, school: boolean): DraftErrors {
  const e: DraftErrors = {}, t = d.taxpayer;
  if (!d.filed) e.filed = 'Choose one';
  if (d.filed === 'yes' && !/^\d{4}-\d{2}-\d{2}$/.test(d.originalFiledOn)) e.originalFiledOn = 'Enter the date you filed';
  d.lines.forEach((l, i) => Object.assign(e, checkLine(l, school, `${i}.`)));
  if (!t.firstName.trim()) e.firstName = 'Enter a first name';
  if (!t.lastName.trim()) e.lastName = 'Enter a last name';
  if (t.address.trim().length < 3) e.address = 'Enter a street address';
  if (t.city.trim().length < 2) e.city = 'Enter a city';
  if (!/^[A-Za-z]{2}$/.test(t.state.trim())) e.state = 'Two letters, like NE';
  if (!/^\d{5}(-\d{4})?$/.test(t.zip.trim())) e.zip = 'Enter a 5-digit ZIP code';
  return e;
}

/** Carries an estimate through sign-up. Session storage only, removed as soon as it is used. */
const KEY = 'claim-start';
export const saveStart = (v: Partial<DraftLine> & { taxYear: string }) => sessionStorage.setItem(KEY, JSON.stringify(v));
export const takeStart = (): (Partial<DraftLine> & { taxYear: string }) | null => { try { return JSON.parse(sessionStorage.getItem(KEY) ?? 'null'); } catch { return null; } };
export const clearStart = () => sessionStorage.removeItem(KEY);
