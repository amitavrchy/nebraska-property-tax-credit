import { STATUS } from '../data';
import { api } from '../kit/api';
import { moment, money, words } from '../kit/format';
import { useLoad, useTitle } from '../kit/hooks';
import type { AuditRow } from '../kit/pages';
import { Loaded, Notice } from '../kit/ui';
import { APP, FilingState } from '../types';

interface Overview { users: { role: string; count: number }[]; filings: { status: FilingState; count: number; credit: number }[]; payments: { count: number; cents: number; provider: string }; messages: { status: string; count: number }[] }
export default function Admin() {
  useTitle('Overview', APP);
  const o = useLoad(() => api.get<Overview>('/v1/admin/overview'), []), log = useLoad(() => api.get<AuditRow[]>('/v1/admin/audit'), []);
  return <><h1>Overview</h1><Loaded from={o}>{(d) => <>{d.payments.provider === 'simulated' && <Notice tone="warn">Payments are in test mode. No money is collected.</Notice>}
    <dl className="figures">{d.users.map((u) => <div key={u.role}><dt>{{ HOMEOWNER: 'Homeowners', CPA: 'CPAs', SYSTEM_ADMIN: 'Admins' }[u.role] ?? u.role}</dt><dd>{u.count}</dd></div>)}<div><dt>Payments</dt><dd>{money(d.payments.cents / 100)}</dd></div></dl>
    <div className="table-wrap"><table><thead><tr><th>Claim status</th><th className="num">Claims</th><th className="num">Estimated credit</th></tr></thead><tbody>{d.filings.map((f) => <tr key={f.status}><th scope="row">{STATUS[f.status][1]}</th><td className="num">{f.count}</td><td className="num">{money(f.credit)}</td></tr>)}</tbody></table></div></>}</Loaded>
    <section className="stack"><h2>Recent activity</h2><Loaded from={log}>{(rows) => <div className="table-wrap"><table><thead><tr><th>When</th><th>What</th><th>Who</th></tr></thead><tbody>{rows.slice(0, 50).map((r) => <tr key={r.id}><td>{moment(r.at)}</td><td>{words(r.action)}</td><td>{r.actorRole ? words(r.actorRole.toLowerCase()) : 'System'}</td></tr>)}</tbody></table></div>}</Loaded></section></>;
}
