import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { Session, User } from '@supabase/supabase-js';
import { useQueryClient } from '@tanstack/react-query';
import { supabase, supabaseEnabled } from './supabase';

type SendCodeOptions = {
  /** Allow Supabase to create the user when the email is new. */
  createUser?: boolean;
};

type AuthContextValue = {
  enabled: boolean;
  loading: boolean;
  session: Session | null;
  user: User | null;
  signInWithPassword: (email: string, password: string) => Promise<void>;
  /** `signed-in` means a session already exists; `confirm` means Supabase emailed a confirmation. */
  signUpWithPassword: (email: string, password: string) => Promise<'signed-in' | 'confirm' | 'existing'>;
  sendEmailCode: (email: string, options?: SendCodeOptions) => Promise<void>;
  verifyEmailCode: (email: string, token: string) => Promise<void>;
  signOut: () => Promise<void>;
  /** Deletes the signed-in user and all of their data. */
  deleteAccount: () => Promise<void>;
};

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const cacheOwner = useRef<string | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(supabaseEnabled);

  useEffect(() => {
    if (!supabase) {
      setLoading(false);
      return;
    }

    const client = supabase;
    let mounted = true;

    void client.auth.getSession().then(({ data }) => {
      if (mounted) {
        cacheOwner.current = data.session?.user?.id ?? null;
        setSession(data.session);
        setLoading(false);
      }
    });

    const { data: authState } = client.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession);
      setLoading(false);
      // Supabase emits SIGNED_IN every time a hidden tab becomes visible again
      // and TOKEN_REFRESHED when it rotates the token. Clearing the query cache
      // for those made every app or tab switch look like a refresh and sent
      // every screen back to the backend. Only a different account, or signing
      // out, should drop cached data.
      const nextOwner = nextSession?.user?.id ?? null;
      if (nextOwner !== cacheOwner.current) {
        cacheOwner.current = nextOwner;
        queryClient.clear();
      }
    });

    return () => {
      mounted = false;
      authState.subscription.unsubscribe();
    };
  }, [queryClient]);

  const value = useMemo<AuthContextValue>(() => ({
    enabled: supabaseEnabled,
    loading,
    session,
    user: session?.user ?? null,
    signInWithPassword: async (email, password) => {
      if (!supabase) return;
      const { error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) throw error;
    },
    signUpWithPassword: async (email, password) => {
      if (!supabase) return 'confirm';
      const { data, error } = await supabase.auth.signUp({ email, password });
      if (error) throw error;
      if (data.session) return 'signed-in';
      // Supabase hides existing accounts by returning a user with no identities.
      if (data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
        return 'existing';
      }
      return 'confirm';
    },
    sendEmailCode: async (email, options) => {
      if (!supabase) return;
      const { error } = await supabase.auth.signInWithOtp({
        email,
        options: { shouldCreateUser: Boolean(options?.createUser) },
      });
      if (error) throw error;
    },
    verifyEmailCode: async (email, token) => {
      if (!supabase) return;
      const { error } = await supabase.auth.verifyOtp({ email, token, type: 'email' });
      if (error) throw error;
    },
    signOut: async () => {
      if (!supabase) return;
      const { error } = await supabase.auth.signOut();
      if (error) throw error;
    },
    deleteAccount: async () => {
      if (!supabase) return;
      // Storage cleanup and the auth/database delete both happen server-side in
      // the delete-account edge function, so a closed tab cannot leave uploads
      // behind.
      const { error } = await supabase.functions.invoke('delete-account', { method: 'POST' });
      if (error) throw error;
      await supabase.auth.signOut({ scope: 'local' });
    },
  }), [loading, session]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const value = useContext(AuthContext);
  if (!value) throw new Error('useAuth must be used inside AuthProvider');
  return value;
}
