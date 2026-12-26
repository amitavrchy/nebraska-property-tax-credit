import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api, query } from '../kit/api';
import { isEmail } from '../kit/format';
import { useDebounced, useForm, useLoad, useTitle } from '../kit/hooks';
import { Button, Dialog, Empty, Field, Input, Loaded, Problem } from '../kit/ui';
import { APP } from '../types';

interface Client { id: string; name: string; email: string | null; reference: string | null; _count: { filings: number } }
export default function CpaClients() {
  useTitle('Clients', APP);
  const [search, setSearch] = useState(''), [open, setOpen] = useState(false), s = useDebounced(search);
  const list = useLoad(() => api.get<Client[]>(`/v1/cpa/clients${query({ search: s })}`), [s]);
  const f = useForm({ name: '', email: '', reference: '' }, (v) => ({ name: v.name.trim() ? undefined : 'Enter a name', email: v.email && !isEmail(v.email) ? 'Enter a valid email or leave it empty' : undefined }),
    async (v) => { await api.post('/v1/cpa/clients', { name: v.name.trim(), ...(v.email ? { email: v.email.trim() } : {}), ...(v.reference ? { reference: v.reference.trim() } : {}) }); setOpen(false); f.setValues({ name: '', email: '', reference: '' }); await list.reload(); });
  return <><header className="page-head"><h1>Clients</h1><Button kind="primary" onClick={() => setOpen(true)}>Add a client</Button></header><div className="filters"><Field label="Find a client"><Input type="search" value={search} onChange={setSearch} /></Field></div>
    <Loaded from={list}>{(rows) => rows.length ? <div className="table-wrap"><table><thead><tr><th>Name</th><th>Reference</th><th>Email</th><th className="num">Claims</th><th><span className="sr">Actions</span></th></tr></thead><tbody>{rows.map((c) => <tr key={c.id}><th scope="row">{c.name}</th><td>{c.reference}</td><td>{c.email}</td><td className="num">{c._count.filings}</td><td className="end"><Link to={`/filings/new?client=${c.id}`}>New claim</Link></td></tr>)}</tbody></table></div> : <Empty title={s ? 'No clients match' : 'No clients yet'}>{s ? undefined : 'Importing a spreadsheet adds clients for you.'}</Empty>}</Loaded>
    <Dialog open={open} onClose={() => setOpen(false)} title="Add a client"><form {...f.bind} className="stack"><Problem error={f.error} /><Field label="Name" error={f.errors.name}><Input value={f.values.name} onChange={(v) => f.set('name', v)} /></Field><Field label="Email (optional)" error={f.errors.email}><Input type="email" value={f.values.email} onChange={(v) => f.set('email', v)} /></Field><Field label="Your reference (optional)" hint="Not a Social Security number"><Input maxLength={60} value={f.values.reference} onChange={(v) => f.set('reference', v)} /></Field><div className="actions"><Button type="submit" kind="primary" busy={f.busy}>Add client</Button></div></form></Dialog></>;
}
