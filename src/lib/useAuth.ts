import type { User } from '@supabase/supabase-js';
import { useCallback, useEffect, useState } from 'react';
import { getMyProfile, sb, updateMyProfile, type Profile } from './api';

export interface AuthState {
  user: User | null;
  profile: Profile | null;
  loading: boolean;
  saveProfile: (patch: Partial<Profile>) => Promise<Profile>;
  reloadProfile: () => Promise<void>;
}

export function useAuth(): AuthState {
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [loading, setLoading] = useState(!!sb);

  useEffect(() => {
    if (!sb) return;
    sb.auth.getSession().then(({ data }) => {
      setUser(data.session?.user ?? null);
      if (!data.session) setLoading(false);
    });
    const { data } = sb.auth.onAuthStateChange((_e, session) => setUser(session?.user ?? null));
    return () => data.subscription.unsubscribe();
  }, []);

  const reloadProfile = useCallback(async () => {
    if (!user) { setProfile(null); setLoading(false); return; }
    // The profile row is created by a database trigger right after sign-up; retry briefly if it isn't there yet.
    for (let i = 0; i < 5; i++) {
      const p = await getMyProfile(user.id).catch(() => null);
      if (p) { setProfile(p); break; }
      await new Promise((r) => setTimeout(r, 600));
    }
    setLoading(false);
  }, [user]);

  useEffect(() => { reloadProfile(); }, [reloadProfile]);

  const saveProfile = useCallback(async (patch: Partial<Profile>) => {
    if (!user) throw new Error('Not signed in');
    const p = await updateMyProfile(user.id, patch);
    setProfile(p);
    return p;
  }, [user]);

  return { user, profile, loading, saveProfile, reloadProfile };
}
