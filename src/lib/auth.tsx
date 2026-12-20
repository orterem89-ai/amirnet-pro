import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { Session } from '@supabase/supabase-js';
import { supabase } from './supabase';
import { flushOutbox, getProfile } from './api';
import type { Profile } from './types';

interface AuthCtx {
  session: Session | null;
  uid: string | null;
  profile: Profile | null;
  loading: boolean;
  recovery: boolean;
  refreshProfile: () => Promise<void>;
  setProfile: (p: Profile) => void;
  signOut: () => Promise<void>;
}

const Ctx = createContext<AuthCtx | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [loading, setLoading] = useState(true);
  const [recovery, setRecovery] = useState(false);
  const uid = session?.user.id ?? null;

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => { setSession(data.session); if (!data.session) setLoading(false); });
    const { data: sub } = supabase.auth.onAuthStateChange((event, s) => {
      if (event === 'PASSWORD_RECOVERY') setRecovery(true);
      if (event === 'SIGNED_OUT') { setProfile(null); setRecovery(false); }
      if (event === 'USER_UPDATED') setRecovery(false);
      setSession(s);
      if (!s) setLoading(false);
    });
    return () => sub.subscription.unsubscribe();
  }, []);

  const refreshProfile = useCallback(async () => {
    if (!uid) return;
    try {
      // the profile row is created by a DB trigger on sign-up; retry briefly in case it is still being written
      let p = await getProfile(uid);
      for (let i = 0; !p && i < 3; i++) { await new Promise((r) => setTimeout(r, 400)); p = await getProfile(uid); }
      setProfile(p);
    } finally { setLoading(false); }
  }, [uid]);

  useEffect(() => {
    if (!uid) return;
    setLoading(true);
    refreshProfile();
    flushOutbox(uid);
    const onOnline = () => flushOutbox(uid);
    window.addEventListener('online', onOnline);
    return () => window.removeEventListener('online', onOnline);
  }, [uid, refreshProfile]);

  useEffect(() => {
    const t = profile?.theme ?? (localStorage.getItem('amirnet-theme') as Profile['theme'] | null) ?? 'system';
    applyTheme(t);
  }, [profile?.theme]);

  const value = useMemo<AuthCtx>(() => ({
    session, uid, profile, loading, recovery, refreshProfile, setProfile,
    signOut: async () => { await supabase.auth.signOut(); },
  }), [session, uid, profile, loading, recovery, refreshProfile]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function applyTheme(t: Profile['theme']) {
  localStorage.setItem('amirnet-theme', t);
  const dark = t === 'dark' || (t === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#0b1020' : '#f6f7fb');
}

export function useAuth(): AuthCtx {
  const c = useContext(Ctx);
  if (!c) throw new Error('useAuth outside provider');
  return c;
}
