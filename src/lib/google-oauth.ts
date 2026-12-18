import { supabase } from './supabase';

/**
 * Google sign-in that starts and ends on this origin.
 *
 * Supabase's hosted OAuth redirects through `<project-ref>.supabase.co`, and
 * Google's account chooser displays that hostname. Instead, the browser starts
 * the OAuth authorization-code flow itself with `redirect_uri` = this origin's
 * `/login` (so Google shows `memorisle.com`), Google returns a code to that
 * page, the `google-signin` Edge Function exchanges it for a Google ID token,
 * and Supabase creates the session with `signInWithIdToken`.
 */
const STORAGE_KEY = 'memorisle:google-oauth';
const MAX_AGE_MS = 10 * 60 * 1000;
const AUTHORIZE_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
/** Must match the redirect URI registered on the Google OAuth client. */
export const GOOGLE_REDIRECT_PATH = '/login';

type PendingGoogleSignIn = {
  state: string;
  codeVerifier: string;
  /** Raw nonce: passed to Supabase so it can check the ID token. */
  nonce: string;
  /** Hashed nonce: sent to Google and echoed in the ID token. */
  nonceHash: string;
  createdAt: number;
};

export type GoogleCallback =
  | { status: 'none' }
  | { status: 'error'; message: string }
  | { status: 'ok'; code: string; pending: PendingGoogleSignIn };

function base64Url(bytes: Uint8Array) {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function randomString(byteLength: number) {
  const bytes = new Uint8Array(byteLength);
  crypto.getRandomValues(bytes);
  return base64Url(bytes);
}

async function sha256(value: string) {
  if (!crypto.subtle) throw new Error('Google sign-in needs a secure (https) connection.');
  return new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value)));
}

async function sha256Base64Url(value: string) {
  return base64Url(await sha256(value));
}

/**
 * Supabase hashes the raw nonce it receives with SHA-256 and compares it with
 * the ID token's `nonce` claim (lowercase hex), so Google must receive that
 * same hex digest rather than the raw value.
 */
async function sha256Hex(value: string) {
  const digest = await sha256(value);
  return Array.from(digest, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

function readPending(): PendingGoogleSignIn | null {
  try {
    const raw = window.sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PendingGoogleSignIn> | null;
    if (
      typeof parsed?.state !== 'string' ||
      typeof parsed.codeVerifier !== 'string' ||
      typeof parsed.nonce !== 'string' ||
      typeof parsed.nonceHash !== 'string' ||
      typeof parsed.createdAt !== 'number'
    ) {
      return null;
    }
    return parsed as PendingGoogleSignIn;
  } catch {
    return null;
  }
}

function clearPending() {
  try {
    window.sessionStorage.removeItem(STORAGE_KEY);
  } catch {
    // Private mode: nothing was stored.
  }
}

/** Sends the browser to Google. The chooser shows this origin's host. */
export async function beginGoogleSignIn(clientId: string): Promise<void> {
  if (!crypto.subtle || !crypto.getRandomValues) {
    throw new Error('Google sign-in needs a secure (https) connection.');
  }
  const state = randomString(24);
  const codeVerifier = randomString(48);
  const nonce = randomString(24);
  const nonceHash = await sha256Hex(nonce);
  const codeChallenge = await sha256Base64Url(codeVerifier);

  const pending: PendingGoogleSignIn = { state, codeVerifier, nonce, nonceHash, createdAt: Date.now() };
  window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(pending));

  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: `${window.location.origin}${GOOGLE_REDIRECT_PATH}`,
    response_type: 'code',
    scope: 'openid email profile',
    state,
    code_challenge: codeChallenge,
    code_challenge_method: 'S256',
    nonce: nonceHash,
    prompt: 'select_account',
  });
  window.location.assign(`${AUTHORIZE_URL}?${params.toString()}`);
}

/**
 * Reads (and removes) a Google callback from the current URL. Safe to call on
 * every `/login` render: it returns `{ status: 'none' }` when the URL carries
 * no Google parameters.
 */
export function readGoogleCallback(): GoogleCallback {
  const params = new URLSearchParams(window.location.search);
  const error = params.get('error');
  const code = params.get('code');
  const state = params.get('state');
  if (!error && !code) return { status: 'none' };

  // Drop the one-time query parameters so a refresh cannot replay the code.
  window.history.replaceState({}, '', window.location.pathname);

  if (error) {
    clearPending();
    return {
      status: 'error',
      message: error === 'access_denied' ? 'Google sign-in was cancelled.' : 'Google could not complete the sign-in.',
    };
  }

  const pending = readPending();
  clearPending();
  if (!pending || !state || state !== pending.state || Date.now() - pending.createdAt > MAX_AGE_MS) {
    return { status: 'error', message: 'That Google sign-in expired. Try again.' };
  }
  return { status: 'ok', code: code as string, pending };
}

async function readFunctionError(error: unknown) {
  const context = (error as { context?: Response }).context;
  if (context && typeof context.json === 'function') {
    const payload = await context.json().catch(() => null) as { error?: unknown } | null;
    if (payload && typeof payload.error === 'string') return payload.error;
    if (context.status === 404) {
      return 'Google sign-in is not configured on the server yet (the google-signin function is not deployed).';
    }
  }
  return error instanceof Error ? error.message : 'Google sign-in failed';
}

/** Trades the authorization code for a Google ID token via the Edge Function. */
export async function exchangeGoogleCode(code: string, pending: PendingGoogleSignIn): Promise<string> {
  if (!supabase) {
    throw new Error('Supabase is not configured. Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY.');
  }
  const { data, error } = await supabase.functions.invoke<{ idToken?: string }>('google-signin', {
    body: { code, codeVerifier: pending.codeVerifier, nonce: pending.nonceHash },
  });
  if (error) throw new Error(await readFunctionError(error));
  if (!data?.idToken) throw new Error('Google did not return a sign-in token. Try again.');
  return data.idToken;
}

/** Raw nonce for supabase.auth.signInWithIdToken (it hashes it itself). */
export function googleNonce(pending: PendingGoogleSignIn) {
  return pending.nonce;
}
