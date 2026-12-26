import { Link } from 'react-router-dom';
import { STATUS, yearTint } from '../data';
import { api } from '../kit/api';
import { money, plural, shortDay } from '../kit/format';
import { useLoad, useTitle } from '../kit/hooks';
import { Empty, Loaded, Status } from '../kit/ui';
import { APP, Filing } from '../types';

export function Deadline({ f }: { f: Filing }) {
  if (!['draft', 'ready'].includes(f.status) || f.daysLeft === null || !f.claimBy) return null;
  return f.daysLeft < 0 ? <Status tone="bad">Closed on {shortDay(f.claimBy)}</Status> : <Status tone={f.daysLeft <= 30 ? 'bad' : f.daysLeft <= 90 ? 'warn' : 'neutral'}>{f.daysLeft === 0 ? 'Mail it today' : `${plural(f.daysLeft, 'day')} left to mail it`}</Status>;
}
export default function Claims() {
  useTitle('My claims', APP);
  const list = useLoad(() => api.get<{ items: Filing[]; total: number }>('/v1/filings'), []);
  return <><header className="page-head"><h1>My claims</h1><Link className="btn btn-primary" to="/filings/new">Start a claim</Link></header>
    <Loaded from={list}>{({ items }) => items.length ? <div className="claims">{items.map((f) => { const [tone, label] = STATUS[f.status]; return <Link key={f.id} className="claim" to={`/filings/${f.id}`}><span className="claim-year" style={{ '--tint': yearTint(f.taxYear) } as React.CSSProperties}>{f.taxYear}</span>
      <span className="claim-main"><strong>Form {f.formType} for {f.taxpayerName}</strong><span className="row"><Status tone={tone}>{label}</Status><Deadline f={f} /></span></span><span className="claim-money">{money(f.totalCredit)}</span></Link>; })}</div>
      : <Empty title="No claims yet" action={<Link className="btn btn-primary" to="/filings/new">Start a claim</Link>}>Have your property tax statement ready. It lists the school and community college amounts you need.</Empty>}</Loaded></>;
}
