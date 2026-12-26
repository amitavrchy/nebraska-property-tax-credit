import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api, saveBlob } from '../kit/api';
import { useAuth } from '../kit/auth';
import { shortDay } from '../kit/format';
import { useAction, useLoad, useTitle } from '../kit/hooks';
import { PasswordForm } from '../kit/pages';
import { Button, Dialog, Field, Input, Loaded, openSigned, Problem, useToast } from '../kit/ui';
import { APP, Doc } from '../types';

function Statements() {
  const docs = useLoad(() => api.get<Doc[]>('/v1/documents'), []), toast = useToast();
  const open = useAction((id: string) => openSigned(() => api.get<{ url: string }>(`/v1/documents/${id}`))), del = useAction(async (id: string) => { await api.del(`/v1/documents/${id}`); toast('Statement deleted'); await docs.reload(); });
  return <section className="stack"><h2>Saved statements</h2><Problem error={open.error ?? del.error} /><Loaded from={docs}>{(rows) => rows.length ? <div className="table-wrap"><table><tbody>{rows.map((d) => <tr key={d.id}><th scope="row">{d.extracted?.parcelId ? `Parcel ${d.extracted.parcelId}` : 'Tax statement'}</th><td>Added {shortDay(d.createdAt)}</td><td className="end"><span className="row" style={{ justifyContent: 'end' }}><Button onClick={() => open.run(d.id)}>Open</Button><Button kind="danger" busy={del.busy} onClick={() => del.run(d.id)}>Delete</Button></span></td></tr>)}</tbody></table></div> : <p>Photos you add to a claim are kept here, encrypted.</p>}</Loaded></section>;
}
export default function Account() {
  useTitle('Account', APP);
  const { user, signOut } = useAuth(), go = useNavigate(), [ask, setAsk] = useState(false), [password, setPassword] = useState('');
  const exp = useAction(async () => saveBlob(new Blob([JSON.stringify(await api.get('/v1/account/export'), null, 2)], { type: 'application/json' }), 'my-property-tax-data.json'));
  const del = useAction(async () => { await api.post('/v1/account/delete', { password }); await signOut(); go('/', { replace: true }); });
  if (user!.mustChangePassword) return <PasswordForm />;
  return <><header className="stack"><h1>Account</h1><p>Signed in as {user!.email}{user!.org && <>, {user!.org.name}</>}</p></header>{user!.role !== 'SYSTEM_ADMIN' && <Statements />}<PasswordForm />
    {user!.role === 'HOMEOWNER' && <section className="stack"><h2>Your data</h2><p>Download everything we hold about you, or delete the account. Deleting removes your claims, forms and statements right away. We keep only the amounts and dates of payments, without your name.</p><Problem error={exp.error} /><div className="actions"><Button busy={exp.busy} onClick={() => exp.run()}>Download my data</Button><Button kind="danger" onClick={() => setAsk(true)}>Delete my account</Button></div></section>}
    <Dialog open={ask} onClose={() => setAsk(false)} title="Delete your account?"><form className="stack" onSubmit={(e) => { e.preventDefault(); void del.run(); }}><p>This cannot be undone. Download your forms first if you still need them.</p><Problem error={del.error} /><Field label="Your password"><Input type="password" autoComplete="current-password" value={password} onChange={setPassword} /></Field><div className="actions"><Button type="submit" kind="danger" busy={del.busy} disabled={!password}>Delete my account</Button><Button onClick={() => setAsk(false)}>Keep it</Button></div></form></Dialog></>;
}
