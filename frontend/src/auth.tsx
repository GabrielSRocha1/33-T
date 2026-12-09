import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { get, getTokens, IS_DEMO, onSessionExpired, post, setTokens } from './api/client';

export type Me = { id: string; fullName: string; cpfMasked: string; birthDate: string; email: string; phone: string; handle: string | null; role: string; status: string; mfaEnabled: boolean; investorProfile: string | null; kycStatus: string | null };
type Ctx = { user: Me | null; ready: boolean; signIn: (s: { accessToken: string; refreshToken: string }) => Promise<Me>; signOut: () => Promise<void>; reload: () => Promise<void> };
const AuthCtx = createContext<Ctx>(null as any);
export const useAuth = () => useContext(AuthCtx);
export const isStaff = (u: Me | null) => !!u && ['ADMIN', 'COMPLIANCE', 'SUPPORT'].includes(u.role);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<Me | null>(null);
  const [ready, setReady] = useState(false);
  const nav = useNavigate();
  const reload = useCallback(async () => { try { setUser(await get<Me>('/me')); } catch { setUser(null); } }, []);
  useEffect(() => { (async () => {
    if (getTokens()) await reload();
    else if (IS_DEMO) { // Modo Criador: abre direto na visão do cliente, sem tela de login
      try { const { loginAs } = await import('./Creator'); const s = await loginAs('ana'); setTokens({ accessToken: s.accessToken, refreshToken: s.refreshToken }); setUser(await get<Me>('/me')); } catch { /* segue para o login */ }
    }
    setReady(true);
  })(); }, [reload]);
  useEffect(() => onSessionExpired(() => { setUser(null); nav('/entrar', { replace: true }); }), [nav]);
  const signIn = useCallback(async (s: { accessToken: string; refreshToken: string }) => { setTokens({ accessToken: s.accessToken, refreshToken: s.refreshToken }); const me = await get<Me>('/me'); setUser(me); return me; }, []);
  const signOut = useCallback(async () => { try { await post('/auth/logout'); } catch { /* sessão já encerrada */ } setTokens(null); setUser(null); }, []);
  return <AuthCtx.Provider value={{ user, ready, signIn, signOut, reload }}>{children}</AuthCtx.Provider>;
}
