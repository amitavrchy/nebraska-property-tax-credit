import { ReactNode } from 'react';
import { useTitle } from './hooks';

export interface AboutText { app: string; what: ReactNode; simulated: string[]; real: string[]; kept: string[]; stack: string }
/** What a visitor should know before trusting anything they see here. */
export function About({ app, what, simulated, real, kept, stack }: AboutText) {
  useTitle('About this project', app);
  const list = (title: string, rows: string[]) => <section className="stack"><h2>{title}</h2><ul>{rows.map((r) => <li key={r}>{r}</li>)}</ul></section>;
  return <main className="page about" id="main"><header className="stack"><h1>About this project</h1>{what}<p><strong>It is a portfolio project, not a running service.</strong> Do not enter real personal details. Nothing you type here is sent to a government office.</p></header>
    <div className="about-cols">{list('What really works', real)}{list('What is only simulated', simulated)}{list('What happens to what you enter', kept)}<section className="stack"><h2>How it is built</h2><p>{stack}</p></section></div></main>;
}
