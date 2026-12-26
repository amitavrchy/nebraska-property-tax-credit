import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { checkDraft, checkLine, clearStart, draftFrom, DraftErrors, loadRules, newDraft, newLine, payload, takeStart, TINTS, toLine, useCounties } from '../data';
import { api } from '../kit/api';
import { useUser } from '../kit/auth';
import { day, money, percent, today } from '../kit/format';
import { useAction, useDebounced, useLoad, useTitle } from '../kit/hooks';
import { Button, Field, FileDrop, Input, Loaded, messageOf, Notice, Problem, Select } from '../kit/ui';
import { APP, Doc, Draft, DraftLine, Estimate, Filing, Rules } from '../types';

const LOOKUP_NOTE = 'The state look-up tool lists the exact amounts for every parcel.';

/** Photo of a statement in, filled fields out. The person still checks every number. */
function Scan({ onRead }: { onRead: (d: Doc) => void }) {
  const [state, setState] = useState<'idle' | 'reading'>('idle'), [message, setMessage] = useState<{ tone: 'good' | 'warn' | 'bad'; text: string }>(), live = useRef(true);
  useEffect(() => { live.current = true; return () => { live.current = false; }; }, []);
  const take = async (file: File) => {
    setState('reading'); setMessage(undefined);
    try {
      let d = await api.upload<Doc>('/v1/documents', file);
      for (let i = 0; d.ocrStatus === 'pending' && i < 40 && live.current; i++) { await new Promise((r) => setTimeout(r, 750)); d = await api.get<Doc>(`/v1/documents/${d.id}`); }
      if (!live.current) return;
      const found = d.extracted && Object.values(d.extracted).some((v) => v !== null && v !== undefined);
      if (d.ocrStatus === 'done' && found) { onRead(d); setMessage({ tone: 'good', text: 'We filled in what we could read. Check each number against your statement.' }); }
      else setMessage({ tone: 'warn', text: d.ocrStatus === 'manual' ? 'The file is saved, but we can only read photos and image files. Type the amounts below.' : 'We could not read the amounts. Try a sharper, straight-on photo, or type them below.' });
    } catch (e) { if (live.current) setMessage({ tone: 'bad', text: messageOf(e) }); } finally { if (live.current) setState('idle'); }
  };
  return <div className="stack"><FileDrop accept="image/png,image/jpeg,application/pdf" busy={state === 'reading'} onFile={take} label="Add a photo of your tax statement" hint="Optional. JPG or PNG. We read the amounts for you." />{message && <Notice tone={message.tone}>{message.text}</Notice>}</div>;
}

function Editor({ initial, rules, filing }: { initial: Draft; rules: Rules; filing?: Filing }) {
  const [d, setD] = useState(initial), [errors, setErrors] = useState<DraftErrors>({}), form = useRef<HTMLFormElement>(null);
  const counties = useCounties(), go = useNavigate(), cpa = useUser().role === 'CPA';
  const year = rules.taxYears.find((y) => String(y.year) === d.taxYear)!, school = year.schoolRate !== null;
  const clear = (...k: string[]) => setErrors((e) => { const n = { ...e }; k.forEach((x) => delete n[x]); return n; });
  const set = (p: Partial<Draft>) => { setD((s) => ({ ...s, ...p })); clear(...Object.keys(p)); };
  const setT = (k: keyof Draft['taxpayer'], v: string) => { setD((s) => ({ ...s, taxpayer: { ...s.taxpayer, [k]: v } })); clear(k); };
  const setL = (i: number, p: Partial<DraftLine>) => { setD((s) => ({ ...s, lines: s.lines.map((l, n) => (n === i ? { ...l, ...p } : l)) })); clear(...Object.keys(p).map((k) => `${i}.${k}`)); };

  // Live estimate from the same rules engine that fills the form.
  const wanted = useDebounced(JSON.stringify({ taxYear: d.taxYear, on: d.filed === 'yes' ? d.originalFiledOn : '', lines: d.lines }), 400);
  const [est, setEst] = useState<{ value?: Estimate; error?: string }>({});
  useEffect(() => {
    const ready = d.lines.filter((l) => !Object.keys(checkLine(l, school)).length);
    if (!ready.length) { setEst({}); return; }
    let on = true;
    api.post<{ years: Estimate[] }>('/v1/estimates', { years: [{ taxYear: Number(d.taxYear), ...(d.filed === 'yes' && d.originalFiledOn ? { originalFiledOn: d.originalFiledOn } : {}), lines: ready.map((l) => toLine(l, school)) }] })
      .then((r) => { if (on) setEst({ value: r.years[0] }); }, (e) => { if (on) setEst({ error: messageOf(e) }); });
    return () => { on = false; };
  }, [wanted]); // eslint-disable-line

  const save = useAction(async () => { const f = filing ? await api.put<Filing>(`/v1/filings/${filing.id}`, payload(d, school)) : await api.post<Filing>('/v1/filings', payload(d, school)); clearStart(); go(`/filings/${f.id}`, { replace: true }); });
  const submit = (e: React.FormEvent) => { e.preventDefault(); const found = checkDraft(d, school); setErrors(found); if (Object.keys(found).length) setTimeout(() => form.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus()); else void save.run(); };
  const read = ({ extracted: x }: Doc) => {
    if (!x) return;
    // Taxes for 2022 are paid in 2023, so the claim year follows from the statement.
    const claim = x.propertyTaxYear ? String(x.propertyTaxYear + 1) : '';
    const v: Partial<DraftLine> = { ...(x.countyNumber ? { countyNumber: String(x.countyNumber) } : {}), ...(x.parcelId ? { parcelId: x.parcelId } : {}), ...(x.schoolTax != null ? { schoolTax: String(x.schoolTax) } : {}), ...(x.collegeTax != null ? { collegeTax: String(x.collegeTax) } : {}), ...(x.propertyTaxYear ? { propertyTaxYear: String(x.propertyTaxYear) } : {}) };
    const at = d.lines.findIndex((l) => !l.parcelId), untouched = d.lines.every((l) => !l.parcelId), useYear = untouched && rules.taxYears.some((y) => String(y.year) === claim);
    setErrors({});
    setD((s) => ({ ...s, ...(useYear ? { taxYear: claim } : {}), lines: at >= 0 ? s.lines.map((l, i) => (i === at ? { ...l, ...v } : l)) : [...s.lines, newLine(s.taxYear, v)] }));
  };
  const t = d.taxpayer, v = est.value;
  return <form ref={form} onSubmit={submit} noValidate className="editor"><div className="stack" style={{ gap: '2.25rem' }}>
    <fieldset><legend>The year</legend><div className="cols">
      <Field label="Taxes paid in"><Select value={d.taxYear} onChange={(y) => setD((s) => ({ ...s, taxYear: y, lines: s.lines.map((l) => (l.propertyTaxYear === String(Number(s.taxYear) - 1) ? { ...l, propertyTaxYear: String(Number(y) - 1) } : l)) }))} options={[...rules.taxYears].reverse().map((y) => [String(y.year), String(y.year)] as const)} /></Field>
      <Field label={cpa ? `Is the ${d.taxYear} return filed?` : `Is your ${d.taxYear} return filed?`} error={errors.filed}><Select value={d.filed} placeholder="Choose one" onChange={(x) => set({ filed: x as Draft['filed'] })} options={[['yes', 'Yes'], ['no', 'No, not yet']]} /></Field>
      {d.filed === 'yes' && <Field label="Date it was filed" hint="This sets your last day to claim." error={errors.originalFiledOn}><Input type="date" min={`${Number(d.taxYear) + 1}-01-01`} max={today()} value={d.originalFiledOn} onChange={(x) => set({ originalFiledOn: x })} /></Field>}</div>
      {year.status === 'pending' && <Notice tone="warn" title={`The ${year.year} form is not out yet`}>You can save a draft now. Amounts use last year's rate until the state publishes the form, usually in late January.</Notice>}</fieldset>
    <fieldset><legend>The property</legend><p>{LOOKUP_NOTE} <a href={rules.lookupTool} target="_blank" rel="noreferrer">Open the state look-up tool</a></p><Scan onRead={read} />
      {d.lines.map((l, i) => <div key={l.key} className="parcel" style={{ '--tint': TINTS[i % 4] } as React.CSSProperties}>{d.lines.length > 1 && <header><h3>Parcel {i + 1}</h3><Button kind="quiet" onClick={() => { setErrors({}); setD((s) => ({ ...s, lines: s.lines.filter((x) => x.key !== l.key) })); }}>Remove parcel {i + 1}</Button></header>}
        <div className="cols"><Field label="County" error={errors[`${i}.countyNumber`]}><Select value={l.countyNumber} placeholder="Choose a county" onChange={(x) => setL(i, { countyNumber: x })} options={counties.map((c) => [String(c.number), c.name] as const)} /></Field>
          <Field label="Parcel ID" error={errors[`${i}.parcelId`]}><Input value={l.parcelId} autoComplete="off" onChange={(x) => setL(i, { parcelId: x })} /></Field>
          <Field label="Statement year"><Select value={l.propertyTaxYear} onChange={(x) => setL(i, { propertyTaxYear: x })} options={[0, 1, 2, 3, 4, 5].map((n) => { const y = String(Number(d.taxYear) - n); return [y, y] as const; })} /></Field></div>
        <div className="cols">{school && <Field label={`School district tax paid in ${d.taxYear}`} hint="Leave out bonds" error={errors[`${i}.schoolTax`]}><Input inputMode="decimal" before="$" value={l.schoolTax} onChange={(x) => setL(i, { schoolTax: x })} /></Field>}
          <Field label={`Community college tax paid in ${d.taxYear}`} hint="Leave out bonds" error={errors[`${i}.collegeTax`]}><Input inputMode="decimal" before="$" value={l.collegeTax} onChange={(x) => setL(i, { collegeTax: x })} /></Field></div></div>)}
      {!school && <p className="hint">The {d.taxYear} school credit already came off the tax bill, so there is nothing to claim for it here.</p>}
      <div><Button onClick={() => setD((s) => ({ ...s, lines: [...s.lines, newLine(s.taxYear, { countyNumber: s.lines.at(-1)?.countyNumber ?? '' })] }))}>Add another parcel</Button></div></fieldset>
    <fieldset><legend>{cpa ? 'The taxpayer' : 'About you'}</legend><p>Use the name and mailing address from the tax return. We never ask for a Social Security number. That box stays blank for you to write in by hand.</p>
      <div className="cols"><Field label="First name and initial" error={errors.firstName}><Input autoComplete={cpa ? 'off' : 'given-name'} maxLength={60} value={t.firstName} onChange={(x) => setT('firstName', x)} /></Field><Field label="Last name" error={errors.lastName}><Input autoComplete={cpa ? 'off' : 'family-name'} maxLength={60} value={t.lastName} onChange={(x) => setT('lastName', x)} /></Field></div>
      <div className="cols"><Field label="Spouse first name (joint return)"><Input autoComplete="off" maxLength={60} value={t.spouseFirstName ?? ''} onChange={(x) => setT('spouseFirstName', x)} /></Field><Field label="Spouse last name"><Input autoComplete="off" maxLength={60} value={t.spouseLastName ?? ''} onChange={(x) => setT('spouseLastName', x)} /></Field></div>
      <Field label="Mailing address" error={errors.address}><Input autoComplete={cpa ? 'off' : 'street-address'} maxLength={120} value={t.address} onChange={(x) => setT('address', x)} /></Field>
      <div className="cols"><Field label="City" error={errors.city}><Input autoComplete={cpa ? 'off' : 'address-level2'} maxLength={60} value={t.city} onChange={(x) => setT('city', x)} /></Field><Field label="State" error={errors.state}><Input maxLength={2} value={t.state} onChange={(x) => setT('state', x.toUpperCase())} /></Field><Field label="ZIP code" error={errors.zip}><Input inputMode="numeric" maxLength={10} autoComplete={cpa ? 'off' : 'postal-code'} value={t.zip} onChange={(x) => setT('zip', x)} /></Field></div></fieldset>
    <Problem error={save.error} />{Object.keys(errors).length > 0 && <Notice tone="bad">Some answers need another look. They are marked above.</Notice>}
    <div className="actions"><Button type="submit" kind="primary" busy={save.busy}>{filing ? 'Save changes' : 'Save this claim'}</Button><Link className="btn" to={filing ? `/filings/${filing.id}` : '/home'}>Cancel</Link></div></div>
    <aside className="tally" aria-live="polite"><h2>Estimated {d.taxYear} credit</h2>{v ? <><dl>{school && <div><dt>School, {percent(v.schoolRate ?? 0)} of {money(v.schoolTotal)}</dt><dd>{money(v.schoolCredit)}</dd></div>}<div><dt>College, {percent(v.collegeRate)} of {money(v.collegeTotal)}</dt><dd>{money(v.collegeCredit)}</dd></div></dl><div className="sum"><span>Total</span><strong>{money(v.totalCredit)}</strong></div>
      <p className="foot-note">{v.window.claimBy ? v.window.open ? <>Mail Form PTCX by <strong>{day(v.window.claimBy)}</strong>.</> : <strong>The window closed on {day(v.window.claimBy)}. This claim cannot be made.</strong> : v.window.note}</p></>
      : <p className="foot-note">{est.error ?? 'Fill in one parcel and the credit appears here.'}</p>}</aside></form>;
}

export default function ClaimForm() {
  const { id } = useParams(), [q] = useSearchParams(), cpa = useUser().role === 'CPA';
  useTitle(id ? 'Edit claim' : 'New claim', APP);
  const load = useLoad(async () => { const [rules, filing] = await Promise.all([loadRules(), id ? api.get<Filing>(`/v1/filings/${id}`) : undefined]); return { rules, filing }; }, [id]);
  const start = useRef(takeStart());
  return <><header className="page-head"><h1>{id ? 'Edit claim' : cpa ? 'New client claim' : 'New claim'}</h1></header><Loaded from={load}>{({ rules, filing }) => {
    if (filing && !['draft', 'ready'].includes(filing.status)) return <Notice tone="warn">This claim was already sent, so it can no longer be edited. <Link to={`/filings/${filing.id}`}>Go back to the claim</Link></Notice>;
    const s = start.current, year = s?.taxYear && rules.taxYears.some((y) => String(y.year) === s.taxYear) ? s.taxYear : '2023';
    return <Editor rules={rules} filing={filing} initial={filing ? draftFrom(filing) : newDraft({ taxYear: year, clientId: q.get('client') ?? undefined, lines: [newLine(year, s ? { schoolTax: s.schoolTax, collegeTax: s.collegeTax } : {})] })} />;
  }}</Loaded></>;
}
