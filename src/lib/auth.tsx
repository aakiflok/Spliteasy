import type { Session } from '@supabase/supabase-js';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { fromAuthPhone } from './phone';
import { supabase } from './supabase';

export type Profile = { id: string; phone: string; name: string; currency: string };

type AuthState = {
  ready: boolean;
  session: Session | null;
  phone: string | null; // E.164 of signed-in user
  profile: Profile | null;
  sendCode: (phone: string) => Promise<string | null>;
  verifyCode: (phone: string, code: string) => Promise<string | null>;
  saveProfile: (patch: { name?: string; currency?: string }) => Promise<string | null>;
  signOut: () => Promise<void>;
};

const Ctx = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const phone = fromAuthPhone(session?.user.phone);

  const loadProfile = useCallback(async (s: Session | null) => {
    if (!s) return setProfile(null);
    const { data } = await supabase.from('profiles').select('*').eq('id', s.user.id).maybeSingle();
    setProfile((data as Profile) ?? null);
  }, []);

  useEffect(() => {
    let alive = true;
    supabase.auth.getSession().then(async ({ data }) => {
      if (!alive) return;
      setSession(data.session);
      await loadProfile(data.session);
      setReady(true);
    });
    const { data: sub } = supabase.auth.onAuthStateChange((_event, s) => {
      setSession(s);
      // Defer DB calls out of the auth callback (avoids a supabase-js deadlock).
      setTimeout(() => loadProfile(s), 0);
    });
    return () => {
      alive = false;
      sub.subscription.unsubscribe();
    };
  }, [loadProfile]);

  const value = useMemo<AuthState>(
    () => ({
      ready,
      session,
      phone,
      profile,
      async sendCode(p) {
        const { error } = await supabase.auth.signInWithOtp({ phone: p });
        return error?.message ?? null;
      },
      async verifyCode(p, code) {
        const { data, error } = await supabase.auth.verifyOtp({ phone: p, token: code, type: 'sms' });
        if (error) return error.message;
        setSession(data.session);
        await loadProfile(data.session);
        return null;
      },
      async saveProfile(patch) {
        if (!session || !phone) return 'Not signed in';
        const row = {
          id: session.user.id,
          phone,
          name: patch.name ?? profile?.name ?? '',
          currency: patch.currency ?? profile?.currency ?? 'CAD',
        };
        const { data, error } = await supabase.from('profiles').upsert(row).select().single();
        if (error) return error.message;
        setProfile(data as Profile);
        return null;
      },
      async signOut() {
        await supabase.auth.signOut();
        setProfile(null);
      },
    }),
    [ready, session, phone, profile, loadProfile],
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAuth() {
  const v = useContext(Ctx);
  if (!v) throw new Error('useAuth must be inside AuthProvider');
  return v;
}
