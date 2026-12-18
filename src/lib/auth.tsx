import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { Session, User } from '@supabase/supabase-js';
import { useQueryClient } from '@tanstack/react-query';
import { supabase, supabaseEnabled } from './supabase';

type AuthContextValue = {
  enabled: boolean;
  loading: boolean;
  session: Session | null;
  user: User | null;
  /** Sends a 6-digit sign-in / sign-up code. New emails create the account. */
  sendEmailCode: (email: string) => Promise<void>;
  verifyEmailCode: (email: string, token: string) => Promise<void>;
  /** Redirects to Google and back to /app. Needs the Google provider enabled in Supabase. */
  signInWithGoogle: () => Promise<void>;
  /**
   * Signs in with a Google Identity Services ID token (credential) from our own
   * origin, so the Google account chooser shows this site instead of the
   * Supabase project hostname.
   */
  signInWithGoogleIdToken: (credential: string) => Promise<void>;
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
    sendEmailCode: async (email) => {
      if (!supabase) return;
      // One door for both cases: unknown emails become accounts, known emails
      // get signed straight back in. GoTrue hides whether the email existed.
      const { error } = await supabase.auth.signInWithOtp({
        email,
        options: { shouldCreateUser: true },
      });
      if (error) throw error;
    },
    verifyEmailCode: async (email, token) => {
      if (!supabase) return;
      const { error } = await supabase.auth.verifyOtp({ email, token, type: 'email' });
      if (error) throw error;
    },
    signInWithGoogle: async () => {
      if (!supabase) return;
      const { error } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo: `${window.location.origin}/app`,
          queryParams: { prompt: 'select_account' },
        },
      });
      if (error) throw error;
    },
    signInWithGoogleIdToken: async (credential) => {
      if (!supabase) return;
      const { error } = await supabase.auth.signInWithIdToken({
        provider: 'google',
        token: credential,
      });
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
