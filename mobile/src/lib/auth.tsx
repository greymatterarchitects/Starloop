import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { getSession, loadSession, onSession, post, setSession, type Session } from './api';

type Auth = {
  ready: boolean;
  session: Session;
  signedIn: boolean;
  login: (email: string, password: string) => Promise<void>;
  signup: (email: string, password: string, name: string, elapsed: number) => Promise<void>;
  logout: () => Promise<void>;
  refresh: (user: any) => void;
};
const Ctx = createContext<Auth>(null as any);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [session, set] = useState<Session>(getSession());
  useEffect(() => {
    const off = onSession(set);
    loadSession().finally(() => setReady(true));
    return off;
  }, []);
  const value: Auth = {
    ready, session, signedIn: !!session?.token,
    login: async (email, password) => { const r = await post('/api/fans/auth/login', { email, password }); setSession({ token: r.token, user: r.user }); },
    signup: async (email, password, name, elapsed) => { const r = await post('/api/fans/auth/signup', { email, password, name, elapsed, adult: true }); setSession({ token: r.token, user: r.user }); },
    logout: async () => { await post('/api/fans/auth/logout').catch(() => {}); setSession(null); },
    refresh: (user) => { const s = getSession(); if (s) setSession({ ...s, user }); },
  };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
export const useAuth = () => useContext(Ctx);
