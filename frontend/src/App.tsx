import { lazy, Suspense } from 'react';
import { Link, Navigate, NavLink, Outlet, Route, Routes } from 'react-router-dom';
import { AuthProvider, RequireAuth, useAuth } from './kit/auth';
import { DemoProvider } from './kit/demo';
import { Forgot, Login, Register, Reset, Team } from './kit/pages';
import { Button, Empty, Loading, ToastProvider } from './kit/ui';
import Landing from './pages/Landing';
import { APP } from './types';

const About = lazy(() => import('./pages/About'));
const Homestead = lazy(() => import('./pages/Homestead')), Claims = lazy(() => import('./pages/Claims')), ClaimForm = lazy(() => import('./pages/ClaimForm')), ClaimDetail = lazy(() => import('./pages/ClaimDetail'));
const Checkout = lazy(() => import('./pages/Checkout')), Account = lazy(() => import('./pages/Account')), Cpa = lazy(() => import('./pages/Cpa')), CpaImport = lazy(() => import('./pages/CpaImport')), CpaClients = lazy(() => import('./pages/CpaClients')), Admin = lazy(() => import('./pages/Admin'));

const LINKS: Record<string, [string, string][]> = {
  HOMEOWNER: [['/filings', 'My claims'], ['/homestead', 'Homestead check'], ['/account', 'Account']],
  CPA: [['/cpa', 'Claims'], ['/cpa/import', 'Import'], ['/cpa/clients', 'Clients'], ['/team', 'Team'], ['/account', 'Account']],
  SYSTEM_ADMIN: [['/admin', 'Overview'], ['/account', 'Account']],
};
function Shell() {
  const { user, signOut } = useAuth();
  const links: [string, string][] = user ? LINKS[user.role] ?? [] : [['/homestead', 'Homestead check'], ['/login', 'Sign in'], ['/register', 'Sign up']];
  return <><a className="skip" href="#main">Skip to content</a>
    <header className="top"><div className="top-in"><Link className="brand" to={user ? '/home' : '/'}><img src="/icon.svg" alt="" />{APP}</Link>
      <nav aria-label="Main">{links.map(([to, l]) => <NavLink key={to} to={to} end={to === '/cpa'}>{l}</NavLink>)}</nav>{user && <Button kind="quiet" onClick={signOut}>Sign out</Button>}</div></header>
    <Suspense fallback={<div className="page-wait"><Loading /></div>}><Outlet /></Suspense>
    <footer className="foot"><div><p>Every amount here is an estimate until the Nebraska Department of Revenue decides your claim.</p><p>This is a private service. It is not part of the State of Nebraska, and it does not give tax advice. The state's forms are free at <a href="https://revenue.nebraska.gov">revenue.nebraska.gov</a>.</p><p><Link to="/about">About this project</Link></p></div></footer></>;
}
const HOME: Record<string, string> = { HOMEOWNER: '/filings', CPA: '/cpa', SYSTEM_ADMIN: '/admin' };
function Home() { const { user } = useAuth(); return <Navigate to={HOME[user?.role ?? ''] ?? '/'} replace />; }
const Pad = () => <main className="page" id="main"><Outlet /></main>;

export default function App() {
  return <ToastProvider><AuthProvider><DemoProvider><Routes><Route element={<Shell />}>
    <Route index element={<Landing />} />
    <Route path="about" element={<About />} />
    <Route path="login" element={<Login app={APP} more={<p>New here? <Link to="/register">Create an account</Link></p>} />} />
    <Route path="register" element={<Register app={APP} roles={[{ role: 'HOMEOWNER', label: 'A homeowner or land owner' }, { role: 'CPA', label: 'A CPA or tax preparer', org: 'Firm name' }]} />} />
    <Route path="forgot" element={<Forgot app={APP} />} /><Route path="reset" element={<Reset app={APP} />} />
    <Route element={<Pad />}>
      <Route path="homestead" element={<Homestead />} />
      <Route element={<RequireAuth />}><Route path="home" element={<Home />} /><Route path="account" element={<Account />} /></Route>
      <Route element={<RequireAuth roles={['HOMEOWNER', 'CPA']} home="/home" />}>
        <Route path="filings" element={<Claims />} /><Route path="filings/new" element={<ClaimForm />} /><Route path="filings/:id" element={<ClaimDetail />} /><Route path="filings/:id/edit" element={<ClaimForm />} /><Route path="checkout/:id" element={<Checkout />} />
      </Route>
      <Route element={<RequireAuth roles={['CPA']} home="/home" />}><Route path="cpa" element={<Cpa />} /><Route path="cpa/import" element={<CpaImport />} /><Route path="cpa/clients" element={<CpaClients />} /><Route path="team" element={<Team app={APP} roles={[['CPA', 'CPA']]} />} /></Route>
      <Route element={<RequireAuth roles={['SYSTEM_ADMIN']} home="/home" />}><Route path="admin" element={<Admin />} /></Route>
      <Route path="*" element={<Empty title="This page does not exist" action={<Link className="btn" to="/">Go to the start page</Link>} />} />
    </Route>
  </Route></Routes></DemoProvider></AuthProvider></ToastProvider>;
}
