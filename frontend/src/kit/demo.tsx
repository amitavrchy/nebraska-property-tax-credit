import { createContext, ReactNode, useContext, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api, Session } from './api';
import { useAuth } from './auth';
import { useAction } from './hooks';
import { Button, Problem, translate as tr } from './ui';

interface Demo { on: boolean; accounts: { role: string; label: string; about: string }[] }
const OFF: Demo = { on: false, accounts: [] };
const Ctx = createContext(OFF);

/** Asks the API once whether this copy is a demo. If that fails, the app is an ordinary one. */
export function DemoProvider({ children }: { children: ReactNode }) {
  const [demo, set] = useState(OFF);
  useEffect(() => { let on = true; api.get<Demo>('/v1/demo').then((d) => { if (on) set(d); }, () => undefined); return () => { on = false; }; }, []);
  return <Ctx.Provider value={demo}>{demo.on && <p className="demo-bar">{tr('This is a demo. Every person and record in it is made up.')} <Link to="/about">{tr('About this project')}</Link></p>}{children}</Ctx.Provider>;
}

/** One button per made-up account. Shows nothing unless the API says this copy is a demo. */
export function DemoDoors({ title = 'Look around without an account' }: { title?: string }) {
  const { accounts } = useContext(Ctx), { user, start } = useAuth(), go = useNavigate();
  const enter = useAction(async (role: string) => { start(await api.post<Session>('/v1/demo', { role })); go('/home'); });
  if (!accounts.length || user) return null;
  return <section className="doors" aria-label={tr(title)}><h2>{tr(title)}</h2><Problem error={enter.error} />
    <ul>{accounts.map((a) => <li key={a.role}><div><strong>{tr(a.label)}</strong><span>{tr(a.about)}</span></div><Button disabled={enter.busy} aria-label={`${tr('Open as')} ${tr(a.label).toLowerCase()}`} onClick={() => void enter.run(a.role)}>{tr('Open')}</Button></li>)}</ul></section>;
}
