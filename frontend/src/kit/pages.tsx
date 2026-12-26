import { ReactNode, useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { api, Session, User } from './api';
import { useAuth, useUser } from './auth';
import { DemoDoors } from './demo';
import { isEmail } from './format';
import { useAction, useForm, useLoad, useTitle } from './hooks';
import { Button, Dialog, Empty, Field, Input, Loaded, Notice, Problem, Select, Status, useToast } from './ui';

export interface SignupRole { role: string; label: string; org?: string }
const short = (v: string) => (v.length < 10 ? 'Use at least 10 characters' : undefined);
/** Only paths inside this app, so a crafted link cannot send someone elsewhere after sign-in. */
const back = (s: unknown) => { const f = (s as { from?: string } | null)?.from; return f && /^\/(?!\/)/.test(f) ? f : '/home'; };

export function Login({ app, aside, more }: { app: string; aside?: ReactNode; more?: ReactNode }) {
  useTitle('Sign in', app);
  const { user, start } = useAuth(), at = useLocation(), go = useNavigate();
  const f = useForm({ email: '', password: '' }, (v) => ({ email: isEmail(v.email) ? undefined : 'Enter your email address', password: v.password ? undefined : 'Enter your password' }),
    async (v) => { start(await api.post<Session>('/v1/auth/login', v)); go(back(at.state), { replace: true }); });
  if (user) return <Navigate to={back(at.state)} replace />;
  return <main className="auth" id="main">{aside}<form {...f.bind} className="auth-form"><h1>Sign in</h1><Problem error={f.error} />
    <Field label="Email" error={f.errors.email}><Input type="email" autoComplete="username" value={f.values.email} onChange={(v) => f.set('email', v)} /></Field>
    <Field label="Password" error={f.errors.password}><Input type="password" autoComplete="current-password" value={f.values.password} onChange={(v) => f.set('password', v)} /></Field>
    <Button type="submit" kind="primary" busy={f.busy}>Sign in</Button>
    <p><Link to="/forgot">Forgot your password?</Link></p>{more}</form><DemoDoors /></main>;
}

export function Register({ app, roles, aside, title = 'Create an account' }: { app: string; roles: SignupRole[]; aside?: ReactNode; title?: string }) {
  useTitle(title, app);
  const { user, start } = useAuth(), at = useLocation(), go = useNavigate();
  const wanted = new URLSearchParams(at.search).get('role');
  const f = useForm({ role: roles.find((r) => r.role === wanted)?.role ?? roles[0].role, name: '', organizationName: '', email: '', password: '' },
    (v) => ({ name: v.name.trim() ? undefined : 'Enter your name', email: isEmail(v.email) ? undefined : 'Enter an email address like name@example.com', password: short(v.password), organizationName: roles.find((r) => r.role === v.role)?.org && v.organizationName.trim().length < 2 ? 'Enter the name' : undefined }),
    async ({ organizationName, ...v }) => { start(await api.post<Session>('/v1/auth/register', { ...v, name: v.name.trim(), ...(roles.find((r) => r.role === v.role)?.org ? { organizationName: organizationName.trim() } : {}) })); go(back(at.state), { replace: true }); });
  const org = roles.find((r) => r.role === f.values.role)?.org;
  if (user) return <Navigate to={back(at.state)} replace />;
  return <main className="auth" id="main">{aside}<form {...f.bind} className="auth-form"><h1>{title}</h1><Problem error={f.error} />
    {roles.length > 1 && <Field label="I am"><Select value={f.values.role} onChange={(v) => f.set('role', v)} options={roles.map((r) => [r.role, r.label] as const)} /></Field>}
    <Field label="Your name" error={f.errors.name}><Input autoComplete="name" maxLength={120} value={f.values.name} onChange={(v) => f.set('name', v)} /></Field>
    {org && <Field label={org} error={f.errors.organizationName}><Input autoComplete="organization" maxLength={160} value={f.values.organizationName} onChange={(v) => f.set('organizationName', v)} /></Field>}
    <Field label="Email" error={f.errors.email}><Input type="email" autoComplete="email" value={f.values.email} onChange={(v) => f.set('email', v)} /></Field>
    <Field label="Password" hint="At least 10 characters. A few unrelated words work well." error={f.errors.password}><Input type="password" autoComplete="new-password" value={f.values.password} onChange={(v) => f.set('password', v)} /></Field>
    <Button type="submit" kind="primary" busy={f.busy}>Create account</Button>
    <p>Already have an account? <Link to="/login" state={at.state}>Sign in</Link></p></form></main>;
}

export function Forgot({ app }: { app: string }) {
  useTitle('Reset password', app);
  const [sent, setSent] = useState<{ devLink?: string }>();
  const f = useForm({ email: '' }, (v) => ({ email: isEmail(v.email) ? undefined : 'Enter your email address' }), async (v) => setSent(await api.post('/v1/auth/forgot', v)));
  return <main className="auth" id="main"><form {...f.bind} className="auth-form"><h1>Reset your password</h1><Problem error={f.error} />
    {sent ? <><Notice tone="good" title="Check your email">If {f.values.email} has an account, a link is on its way. It works for 30 minutes.</Notice>
      {sent.devLink && <Notice tone="warn" title="Test mode">No email provider is set up, so here is the link: <a href={sent.devLink}>choose a new password</a></Notice>}</>
      : <><Field label="Email" error={f.errors.email}><Input type="email" autoComplete="username" value={f.values.email} onChange={(v) => f.set('email', v)} /></Field><Button type="submit" kind="primary" busy={f.busy}>Email me a link</Button></>}
    <p><Link to="/login">Back to sign in</Link></p></form></main>;
}
export function Reset({ app }: { app: string }) {
  useTitle('Choose a new password', app);
  const { start } = useAuth(), go = useNavigate(), token = useLocation().hash.slice(1);
  const f = useForm({ newPassword: '' }, (v) => ({ newPassword: short(v.newPassword) }), async (v) => { start(await api.post<Session>('/v1/auth/reset', { token, ...v })); go('/home', { replace: true }); });
  return <main className="auth" id="main"><form {...f.bind} className="auth-form"><h1>Choose a new password</h1>
    {token ? <><Problem error={f.error} /><Field label="New password" hint="At least 10 characters" error={f.errors.newPassword}><Input type="password" autoComplete="new-password" value={f.values.newPassword} onChange={(v) => f.set('newPassword', v)} /></Field><Button type="submit" kind="primary" busy={f.busy}>Save and sign in</Button></>
      : <Notice tone="bad">This link is incomplete. Open it again from the email, or <Link to="/forgot">ask for a new one</Link>.</Notice>}</form></main>;
}

export function PasswordForm() {
  const { user, start } = useAuth(), toast = useToast(), go = useNavigate(), first = user!.mustChangePassword;
  const f = useForm({ currentPassword: '', newPassword: '' }, (v) => ({ currentPassword: v.currentPassword ? undefined : 'Enter your current password', newPassword: short(v.newPassword) ?? (v.newPassword === v.currentPassword ? 'Choose a different password' : undefined) }),
    async (v) => { start(await api.post<Session>('/v1/auth/password', v)); f.setValues({ currentPassword: '', newPassword: '' }); toast('Password changed'); if (first) go('/home'); });
  return <form {...f.bind} className="stack narrow"><h2>{first ? 'Choose your own password' : 'Change password'}</h2>{first && <p>You signed in with a temporary password. Replace it to continue.</p>}<Problem error={f.error} />
    <Field label={first ? 'Temporary password' : 'Current password'} error={f.errors.currentPassword}><Input type="password" autoComplete="current-password" value={f.values.currentPassword} onChange={(v) => f.set('currentPassword', v)} /></Field>
    <Field label="New password" hint="At least 10 characters. This signs out your other devices." error={f.errors.newPassword}><Input type="password" autoComplete="new-password" value={f.values.newPassword} onChange={(v) => f.set('newPassword', v)} /></Field>
    <div><Button type="submit" kind="primary" busy={f.busy}>Change password</Button></div></form>;
}

export function Team({ app, roles }: { app: string; roles: readonly (readonly [string, string])[] }) {
  useTitle('Team', app);
  const me = useUser(), team = useLoad(() => api.get<User[]>('/v1/team'), []), [adding, setAdding] = useState(false), [made, setMade] = useState<{ user: User; temporaryPassword: string }>();
  const toggle = useAction(async (u: User) => { await api.patch(`/v1/team/${u.id}`, { disabled: !u.disabledAt }); await team.reload(); });
  const f = useForm({ name: '', email: '', role: roles[0][0] }, (v) => ({ name: v.name.trim() ? undefined : 'Enter a name', email: isEmail(v.email) ? undefined : 'Enter an email address' }),
    async (v) => { setMade(await api.post('/v1/team', v)); setAdding(false); f.setValues({ name: '', email: '', role: roles[0][0] }); await team.reload(); });
  const label = (r: string) => roles.find(([k]) => k === r)?.[1] ?? r;
  return <><header className="page-head"><h1>Team</h1><Button kind="primary" onClick={() => setAdding(true)}>Add a person</Button></header>
    {made && <Notice tone="good" title={`${made.user.name} can sign in now`} action={<Button onClick={() => setMade(undefined)}>I saved it</Button>}>Give them this temporary password in person or by phone. It is shown only once: <code className="secret">{made.temporaryPassword}</code></Notice>}
    <Problem error={toggle.error} />
    <Loaded from={team}>{(rows) => rows.length ? <div className="table-wrap"><table><thead><tr><th>Name</th><th>Email</th><th>Role</th><th>Access</th><th><span className="sr">Actions</span></th></tr></thead><tbody>{rows.map((u) => <tr key={u.id}><th scope="row">{u.name}</th><td>{u.email}</td><td>{label(u.role)}</td>
      <td>{u.disabledAt ? <Status tone="bad">Turned off</Status> : u.mustChangePassword ? <Status tone="warn">Not signed in yet</Status> : <Status tone="good">Active</Status>}</td>
      <td className="end">{u.id !== me.id && <Button busy={toggle.busy} onClick={() => toggle.run(u)}>{u.disabledAt ? 'Turn access on' : 'Turn access off'}</Button>}</td></tr>)}</tbody></table></div> : <Empty title="No one here yet" />}</Loaded>
    <Dialog open={adding} onClose={() => setAdding(false)} title="Add a person"><form {...f.bind} className="stack"><Problem error={f.error} />
      <Field label="Name" error={f.errors.name}><Input value={f.values.name} onChange={(v) => f.set('name', v)} autoComplete="off" /></Field>
      <Field label="Work email" error={f.errors.email}><Input type="email" value={f.values.email} onChange={(v) => f.set('email', v)} autoComplete="off" /></Field>
      {roles.length > 1 && <Field label="Role"><Select value={f.values.role} onChange={(v) => f.set('role', v)} options={roles} /></Field>}
      <div className="actions"><Button type="submit" kind="primary" busy={f.busy}>Add person</Button></div></form></Dialog></>;
}
export interface AuditRow { id: string; at: string; action: string; entity: string; entityId: string | null; actorName?: string; actorRole: string | null; detail: unknown }
