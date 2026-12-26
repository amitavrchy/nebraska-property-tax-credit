import { createContext, ReactNode, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { api, refresh, Session, setAccess, User, whenSignedOut } from './api';
import { Failure, Loading } from './ui';

interface Auth { user: User | null; start: (s: Session) => void; signOut: () => Promise<void> }
const Ctx = createContext<Auth | null>(null);
export const useAuth = () => { const a = useContext(Ctx); if (!a) throw new Error('useAuth needs AuthProvider'); return a; };
/** For screens behind RequireAuth, where a user always exists. */
export const useUser = () => useAuth().user!;

export function AuthProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<{ status: 'loading' | 'ready' | 'failed'; user: User | null; error?: unknown }>({ status: 'loading', user: null });
  const load = useCallback(() => {
    setState({ status: 'loading', user: null });
    refresh().then((s) => setState({ status: 'ready', user: s?.user ?? null }), (error) => setState({ status: 'failed', user: null, error }));
  }, []);
  useEffect(() => { whenSignedOut(() => setState({ status: 'ready', user: null })); load(); }, [load]);
  const value = useMemo<Auth>(() => ({
    user: state.user,
    start: (s) => { setAccess(s.accessToken); setState({ status: 'ready', user: s.user }); },
    signOut: async () => { await api.post('/v1/auth/logout').catch(() => undefined); setAccess(null); setState({ status: 'ready', user: null }); },
  }), [state.user]);
  if (state.status === 'loading') return <div className="page-wait"><Loading /></div>;
  if (state.status === 'failed') return <div className="page-wait"><Failure error={state.error} retry={load} /></div>;
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

/** Route guard. The API enforces the same rules; this only decides what to show. */
export function RequireAuth({ roles, home = '/', login = '/login' }: { roles?: string[]; home?: string; login?: string }) {
  const { user } = useAuth(), at = useLocation();
  if (!user) return <Navigate to={login} replace state={{ from: at.pathname + at.search }} />;
  if (user.mustChangePassword && at.pathname !== '/account') return <Navigate to="/account" replace />;
  if (roles && !roles.includes(user.role)) return <Navigate to={home} replace />;
  return <Outlet />;
}
