import { createClient } from '@supabase/supabase-js';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

// detectSessionInUrl stays off: sign-in completes via OTP codes and
// signInWithIdToken, never via tokens in the URL. Leaving it on would let a
// crafted link silently adopt someone else's session tokens (login CSRF /
// session fixation).
export const supabase = supabaseUrl && supabaseAnonKey
  ? createClient(supabaseUrl, supabaseAnonKey, {
      auth: { detectSessionInUrl: false, persistSession: true, autoRefreshToken: true },
    })
  : null;

export const supabaseEnabled = Boolean(supabase);
