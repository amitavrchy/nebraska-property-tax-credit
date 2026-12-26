import { useCounties } from '../data';
import { api } from '../kit/api';
import { day, money } from '../kit/format';
import { useForm, useTitle } from '../kit/hooks';
import { Button, Field, Input, Notice, Problem, Select } from '../kit/ui';
import { APP } from '../types';
import { useState } from 'react';

interface Result { outcome: 'likely' | 'unlikely' | 'need_more_info'; reasons: string[]; missing: string[]; nextStep: string; applicationYear: number; fileBy: string; tableYear: number; preliminary: boolean; source: string; reliefPercent?: number; estimatedSavings?: number; disclaimer: string }
const CATEGORY = [['age65', 'I am 65 or older'], ['physical_disability', 'I have a physical disability'], ['developmental_disability', 'I have a developmental disability'], ['veteran_100', 'I am a veteran with a 100% service-connected disability'], ['veteran_nonservice', 'I am a veteran disabled by a non-service cause'], ['veteran_spouse', 'I am the unmarried surviving spouse of a qualifying veteran'], ['veteran_va_home', 'The VA helped pay for my home'], ['none', 'None of these']] as const;
const NO_LIMITS = ['veteran_100', 'veteran_spouse', 'veteran_va_home'];
const num = (v: string) => { const n = Number(v.replace(/[$,\s]/g, '')); return v.trim() && Number.isFinite(n) && n >= 0 ? n : undefined; };

export default function Homestead() {
  useTitle('Homestead exemption check', APP);
  const counties = useCounties(), [result, setResult] = useState<Result>();
  const f = useForm({ category: '', birthDate: '', owner: '', filingStatus: '', income: '', medical: '', county: '', value: '', tax: '' },
    (v) => ({ category: v.category ? undefined : 'Choose one', owner: v.category && v.category !== 'none' && !v.owner ? 'Choose one' : undefined, birthDate: v.category === 'age65' && !v.birthDate ? 'Enter your date of birth' : undefined }),
    async (v) => setResult(await api.post<Result>('/v1/homestead/screen', { category: v.category, ...(v.birthDate && v.category === 'age65' ? { birthDate: v.birthDate } : {}), ...(v.filingStatus ? { filingStatus: v.filingStatus } : {}), householdIncome: num(v.income), medicalExpenses: num(v.medical), homeValue: num(v.value), annualTax: num(v.tax), ...(v.county ? { countyNumber: Number(v.county) } : {}), ...(v.owner ? { ownerOccupied: v.owner === 'yes' } : {}) })));
  const v = f.values, asks = v.category && v.category !== 'none', limits = asks && !NO_LIMITS.includes(v.category);
  const set: typeof f.set = (k, x) => { setResult(undefined); f.set(k, x); };
  return <><header className="stack"><h1>Homestead exemption check</h1><p>Your answers are not saved and you do not need an account.</p></header>
    <div className="split"><form {...f.bind} className="stack">
      <Field label="Which fits you or your spouse?" error={f.errors.category}><Select value={v.category} placeholder="Choose one" onChange={(x) => set('category', x)} options={CATEGORY} /></Field>
      {asks && <Field label="Do you own this home and live in it?" hint="From January 1 through August 15" error={f.errors.owner}><Select value={v.owner} placeholder="Choose one" onChange={(x) => set('owner', x)} options={[['yes', 'Yes'], ['no', 'No']]} /></Field>}
      {v.category === 'age65' && <Field label="Date of birth" error={f.errors.birthDate}><Input type="date" value={v.birthDate} onChange={(x) => set('birthDate', x)} /></Field>}
      {limits && <><Field label="Household status"><Select value={v.filingStatus} placeholder="Choose one" onChange={(x) => set('filingStatus', x)} options={[['single', 'Single'], ['joint', 'Married or close relatives who own together']]} /></Field>
        <Field label="Household income last year" hint="Include Social Security. The state counts it."><Input inputMode="decimal" before="$" value={v.income} onChange={(x) => set('income', x)} /></Field>
        <Field label="Medical costs you paid yourself (optional)" hint="The part above 4% of your income is subtracted."><Input inputMode="decimal" before="$" value={v.medical} onChange={(x) => set('medical', x)} /></Field></>}
      {asks && <><Field label="County"><Select value={v.county} placeholder="Choose a county" onChange={(x) => set('county', x)} options={counties.map((c) => [String(c.number), c.name] as const)} /></Field>
        <div className="cols"><Field label="Assessed value of the home"><Input inputMode="decimal" before="$" value={v.value} onChange={(x) => set('value', x)} /></Field><Field label="Yearly tax on it (optional)"><Input inputMode="decimal" before="$" value={v.tax} onChange={(x) => set('tax', x)} /></Field></div></>}
      <Problem error={f.error} /><div><Button type="submit" kind="primary" busy={f.busy}>Check my answers</Button></div></form>
      <section aria-live="polite" className="stack">{result && <><Notice tone={result.outcome === 'likely' ? 'good' : result.outcome === 'unlikely' ? 'neutral' : 'warn'} title={result.outcome === 'likely' ? 'You may well qualify' : result.outcome === 'unlikely' ? 'You probably do not qualify this time' : 'A few answers are missing'}>{result.nextStep}</Notice>
        {result.estimatedSavings !== undefined && <p>Estimated saving: <strong>{money(result.estimatedSavings)}</strong> a year.</p>}
        {result.missing.length > 0 && <ul>{result.missing.map((m) => <li key={m}>{m}</li>)}</ul>}{result.reasons.length > 0 && <ul>{result.reasons.map((m) => <li key={m}>{m}</li>)}</ul>}
        {result.outcome === 'likely' && <p>Applications for {result.applicationYear} close on <strong>{day(result.fileBy)}</strong>. Your county assessor has the form, or call the state helpline at <a href="tel:18884755101">888-475-5101</a>.</p>}
        <p className="hint">{result.disclaimer} {result.preliminary && `Uses the ${result.tableYear} income table, because the ${result.applicationYear} table is not out yet.`} <a href={result.source}>State income table</a></p></>}</section></div></>;
}
