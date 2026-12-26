import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { loadRules, STATUS } from '../data';
import { api, query } from '../kit/api';
import { day, money, plural, shortDay } from '../kit/format';
import { useAction, useDebounced, useLoad, useTitle } from '../kit/hooks';
import { Button, Empty, Field, Input, Loaded, Notice, Pager, Problem, Select, Status, useToast } from '../kit/ui';
import { APP, Checkout, Filing, FilingState } from '../types';
import { Deadline } from './Claims';

interface Summary { firm: string; planUntil: string | null; clients: number; byStatus: { status: FilingState; count: number; credit: number }[] }
export default function Cpa() {
  useTitle('Client claims', APP);
  const [search, setSearch] = useState(''), [status, setStatus] = useState(''), [page, setPage] = useState(1), [picked, setPicked] = useState<Set<string>>(new Set());
  const s = useDebounced(search), go = useNavigate(), toast = useToast();
  const sum = useLoad(() => api.get<Summary>('/v1/cpa/summary'), []), rules = useLoad(loadRules, []);
  const list = useLoad(() => api.get<{ items: Filing[]; total: number }>(`/v1/filings${query({ search: s, status, page })}`), [s, status, page]);
  const zip = useAction(async () => { await api.download('/v1/cpa/forms', 'property-tax-forms.zip', { filingIds: [...picked] }); toast(`${plural(picked.size, 'form')} downloaded`); });
  const plan = useAction(async () => window.location.assign((await api.post<Checkout>('/v1/cpa/plan/checkout')).url));
  const active = !!sum.data?.planUntil && new Date(sum.data.planUntil) > new Date();
  const toggle = (ids: string[], on: boolean) => setPicked((p) => { const n = new Set(p); ids.forEach((i) => (on ? n.add(i) : n.delete(i))); return n; });
  return <><header className="page-head"><h1>Client claims</h1><div className="row"><Link className="btn" to="/cpa/import">Import a spreadsheet</Link><Link className="btn btn-primary" to="/filings/new">New claim</Link></div></header>
    <Loaded from={sum}>{(d) => { const of = (x: FilingState[]) => d.byStatus.filter((b) => x.includes(b.status)); const n = (x: FilingState[]) => of(x).reduce((t, b) => t + b.count, 0); return <><dl className="figures"><div><dt>Clients</dt><dd>{d.clients}</dd></div><div><dt>Still to send</dt><dd>{n(['draft', 'ready'])}</dd></div><div><dt>Waiting on the state</dt><dd>{n(['submitted'])}</dd></div><div><dt>Credit still to send (estimate)</dt><dd>{money(of(['draft', 'ready']).reduce((t, b) => t + b.credit, 0))}</dd></div></dl>
      {active ? <p className="hint">{d.firm} plan active until {day(d.planUntil)}.</p> : <Notice tone="warn" title="Your firm has no active plan" action={<Button kind="primary" busy={plan.busy || !rules.data} onClick={() => plan.run()}>Buy one year{rules.data && ` for ${money(rules.data.fees.cpaPlanCents / 100)}`}</Button>}>You can import and estimate for free. Making the filled forms needs a plan.</Notice>}<Problem error={plan.error} /></>; }}</Loaded>
    <div className="filters"><Field label="Find a taxpayer"><Input type="search" value={search} onChange={(v) => { setSearch(v); setPage(1); }} /></Field><Field label="Status"><Select value={status} placeholder="All" onChange={(v) => { setStatus(v); setPage(1); }} options={Object.entries(STATUS).map(([k, [, l]]) => [k, l] as const)} /></Field>
      <Button kind="primary" disabled={!picked.size || !active} busy={zip.busy} onClick={() => zip.run()}>{picked.size ? `Download ${plural(picked.size, 'form')}` : 'Select claims to download forms'}</Button></div><Problem error={zip.error} />
    <Loaded from={list}>{({ items, total }) => { const ready = items.filter((f) => f.window.formAvailable && f.window.open).map((f) => f.id), all = ready.length > 0 && ready.every((i) => picked.has(i)); return items.length ? <><div className="table-wrap"><table><thead><tr><th><input type="checkbox" aria-label="Select all on this page" checked={all} onChange={(e) => toggle(ready, e.target.checked)} /></th><th>Taxpayer</th><th>Year</th><th>Form</th><th>Status</th><th>Mail by</th><th className="num">Estimated credit</th></tr></thead><tbody>
      {items.map((f) => <tr key={f.id} className="link" onClick={(e) => { if (!(e.target as HTMLElement).closest('input,a')) go(`/filings/${f.id}`); }}><td><input type="checkbox" aria-label={`Select ${f.taxpayerName} ${f.taxYear}`} disabled={!ready.includes(f.id)} checked={picked.has(f.id)} onChange={(e) => toggle([f.id], e.target.checked)} /></td><th scope="row"><Link to={`/filings/${f.id}`}>{f.taxpayerName}</Link></th><td>{f.taxYear}</td><td>{f.formType}</td><td><Status tone={STATUS[f.status][0]}>{STATUS[f.status][1]}</Status></td><td>{f.claimBy ? <>{shortDay(f.claimBy)}<br /><Deadline f={f} /></> : 'With the return'}</td><td className="num">{money(f.totalCredit)}</td></tr>)}</tbody></table></div><Pager page={page} total={total} onPage={setPage} /></>
      : search || status ? <Empty title="No claims match" action={<Button onClick={() => { setSearch(''); setStatus(''); }}>Clear filters</Button>} /> : <Empty title="No client claims yet" action={<Link className="btn btn-primary" to="/cpa/import">Import a spreadsheet</Link>}>Add them one at a time, or import a CSV file with a row for each parcel.</Empty>; }}</Loaded></>;
}
