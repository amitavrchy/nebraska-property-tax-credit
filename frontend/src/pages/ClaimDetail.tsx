import { useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { loadRules, STATUS, useCounties } from '../data';
import { api, ApiError } from '../kit/api';
import { day, money, today } from '../kit/format';
import { useAction, useLoad, useTitle } from '../kit/hooks';
import { Button, Dialog, Field, Input, Loaded, Notice, openSigned, Problem, Status, useToast } from '../kit/ui';
import { APP, Checkout, Filing } from '../types';
import { Deadline } from './Claims';

const MAIL = ['Nebraska Department of Revenue', 'PO Box 98911', 'Lincoln, NE 68509-8911'];
export default function ClaimDetail() {
  const { id } = useParams(), [q] = useSearchParams(), go = useNavigate(), toast = useToast(), counties = useCounties();
  const load = useLoad(() => api.get<Filing>(`/v1/filings/${id}`), [id]), rules = useLoad(loadRules, []);
  const [sentOn, setSentOn] = useState(today()), [removing, setRemoving] = useState(false), [firmPlan, setFirmPlan] = useState(false);
  const f = load.data;
  useTitle(f ? `${f.taxYear} claim for ${f.taxpayerName}` : 'Claim', APP);
  const pay = useAction(async () => { const c = await api.post<Checkout>(`/v1/filings/${id}/checkout`); window.location.assign(c.url); });
  const form = useAction(async () => {
    try { await openSigned(async () => { const r = await api.post<{ url: string; filing: Filing }>(`/v1/filings/${id}/form`); load.setData(r.filing); return r; }); }
    catch (e) { if (e instanceof ApiError && e.code === 'payment_required' && f?.paidAt === null) setFirmPlan(true); throw e; }
  });
  const status = useAction(async (s: string, extra: Record<string, string> = {}) => { load.setData(await api.patch<Filing>(`/v1/filings/${id}/status`, { status: s, ...extra })); toast('Claim updated'); });
  const remove = useAction(async () => { await api.del(`/v1/filings/${id}`); toast('Claim deleted'); go('/home', { replace: true }); });
  return <Loaded from={load}>{(f) => {
    const [tone, label] = STATUS[f.status], editable = ['draft', 'ready'].includes(f.status), ptcx = f.formType === 'PTCX', closed = !f.window.open && editable;
    const firm = !!f.clientId, needsPay = !firm && !f.paidAt && !f.formFileId, sent = ['submitted', 'accepted', 'rejected'].includes(f.status);
    const step = (n: 1 | 2 | 3) => { const at = !f.formFileId ? 1 : !sent ? 2 : 3; return n < at || f.status === 'accepted' ? 'done' : n === at ? 'now' : 'later'; };
    return <><header className="page-head"><div className="stack" style={{ gap: '.4rem' }}><h1>{f.taxYear} claim for {f.taxpayerName}</h1><div className="row"><Status tone={tone}>{label}</Status><Deadline f={f} /></div></div>{editable && <Link className="btn" to={`/filings/${f.id}/edit`}>Edit answers</Link>}</header>
      {q.get('paid') && !f.paidAt && <Notice tone="info" action={<Button onClick={load.reload}>Check again</Button>}>Your payment is being confirmed. This usually takes a few seconds.</Notice>}
      {closed && <Notice tone="bad" title="The deadline has passed">{f.window.note}</Notice>}
      {!f.window.formAvailable && <Notice tone="warn">{f.window.note}</Notice>}
      <dl className="figures"><div><dt>School credit</dt><dd>{money(f.schoolCredit)}</dd></div><div><dt>College credit</dt><dd>{money(f.collegeCredit)}</dd></div><div><dt>Estimated total</dt><dd>{money(f.totalCredit)}</dd></div><div><dt>State form</dt><dd>{f.formType}</dd></div></dl>
      {!closed && f.window.formAvailable && <section className="stack"><h2>What to do next</h2><ol className="steps">
        <li className={step(1)}><span className="n" aria-hidden="true">1</span><div className="body"><h3>Get the filled form</h3>
          {needsPay ? <><p>We fill in the state's Form {f.formType} with your answers. The form itself is free from the state. You pay {money((rules.data?.fees.filingCents ?? 0) / 100)} once for having it checked and filled in, and you can edit and download it again.</p><div className="row"><Button kind="primary" busy={pay.busy || !rules.data} onClick={() => pay.run()}>Continue to payment</Button></div><Problem error={pay.error} /></>
            : <><p>{f.formFileId ? 'Your form is ready. If you edit your answers, get it again.' : 'Everything is in place to make the form.'}</p><div className="row"><Button kind={f.formFileId ? 'plain' : 'primary'} busy={form.busy} onClick={() => form.run()}>{f.formFileId ? 'Open the form' : 'Fill in the form'}</Button></div>{firmPlan ? <Notice tone="warn">Your firm needs an active plan to make forms. <Link to="/cpa">See the plan</Link></Notice> : <Problem error={form.error} />}</>}</div></li>
        <li className={step(2)}><span className="n" aria-hidden="true">2</span><div className="body"><h3>{ptcx ? 'Sign it and mail it' : 'File it with the return'}</h3>
          {ptcx ? <><p>Write in the Social Security number by hand, sign and date the form, and mail it with copies of the paid tax statements to:</p><address>{MAIL.map((l) => <span key={l}>{l}<br /></span>)}</address></> : <p>Send Form PTC together with the {f.taxYear} Form 1040N. If you file online through NebFile or tax software, copy these numbers into the Form PTC screen.</p>}
          {f.formFileId && (f.status === 'ready' || f.status === 'rejected') && <div className="row" style={{ alignItems: 'end' }}><Field label={ptcx ? 'Date you mailed it' : 'Date you filed it'}><Input type="date" max={today()} value={sentOn} onChange={setSentOn} /></Field><Button kind="primary" busy={status.busy} onClick={() => status.run('submitted', { submittedOn: sentOn })}>{ptcx ? 'I mailed it' : 'I filed it'}</Button></div>}
          {f.submittedOn && <p>Sent on {day(f.submittedOn)}.</p>}</div></li>
        <li className={step(3)}><span className="n" aria-hidden="true">3</span><div className="body"><h3>Hear back from the state</h3>
          {f.status === 'submitted' ? <><p>When the state answers, record it here.</p><div className="row"><Button busy={status.busy} onClick={() => status.run('accepted')}>They paid it</Button><Button busy={status.busy} onClick={() => status.run('rejected')}>They sent it back</Button></div></> : f.status === 'accepted' ? <p>The state accepted this claim.</p> : f.status === 'rejected' ? <p>The state returned this claim. Fix what the letter asks for, then send it again and update step 2.</p> : <p>The Department of Revenue sends the refund, or a letter if something is missing.</p>}</div></li></ol><Problem error={status.error} /></section>}
      <section className="stack"><h2>What you told us</h2><div className="table-wrap"><table><thead><tr><th>Parcel</th><th>County</th><th>Statement year</th><th className="num">School tax</th><th className="num">College tax</th></tr></thead><tbody>{f.lines.map((l) => <tr key={`${l.parcelId}${l.propertyTaxYear}`}><th scope="row">{l.parcelId}</th><td>{counties.find((c) => c.number === l.countyNumber)?.name ?? l.countyNumber}</td><td>{l.propertyTaxYear}</td><td className="num">{money(l.schoolTax)}</td><td className="num">{money(l.collegeTax)}</td></tr>)}</tbody></table></div>
        <dl className="facts"><div><dt>Mailing address</dt><dd>{f.taxpayer.address}, {f.taxpayer.city}, {f.taxpayer.state} {f.taxpayer.zip}</dd></div>{f.originalFiledOn && <div><dt>{f.taxYear} return filed</dt><dd>{day(f.originalFiledOn)}</dd></div>}{f.claimBy && <div><dt>Last day to mail the claim</dt><dd>{day(f.claimBy)}</dd></div>}</dl><p className="hint">{f.disclaimer}</p></section>
      {editable && !f.paidAt && <div><Button kind="danger" onClick={() => setRemoving(true)}>Delete this claim</Button></div>}
      <Dialog open={removing} onClose={() => setRemoving(false)} title="Delete this claim?"><p>The answers and any form made from them are removed for good.</p><Problem error={remove.error} /><div className="actions"><Button kind="danger" busy={remove.busy} onClick={() => remove.run()}>Delete claim</Button><Button onClick={() => setRemoving(false)}>Keep it</Button></div></Dialog></>;
  }}</Loaded>;
}
