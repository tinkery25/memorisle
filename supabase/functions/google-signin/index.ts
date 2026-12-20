import { readJsonCapped } from "../_shared/supabase.ts";
import { corsHeaders } from "../_shared/cors.ts";

/**
 * Exchanges a Google OAuth authorization code for a Google ID token.
 *
 * The browser starts the Google sign-in itself with redirect URI
 * `https://<app-origin>/login`, so Google's account chooser shows the app's
 * own domain instead of the Supabase project hostname. Google only hands the
 * authorization code back to that page; this function trades it for an ID
 * token (the client secret never leaves the server) and the browser then
 * creates the Supabase session with `signInWithIdToken`.
 *
 * This function is public (`verify_jwt = false` in supabase/config.jsonc)
 * because the learner is not signed in yet. The caller's origin must be
 * allow-listed (APP_ORIGIN, plus GOOGLE_ALLOWED_ORIGINS for extra hosts), and
 * the code must have been issued for that exact origin and this client.
 *
 * Secrets: GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET (same Web client ID as the
 * VITE_GOOGLE_CLIENT_ID used by the browser).
 */
const GOOGLE_TOKEN_URL = "https://oauth2.googleapis.com/token";
const GOOGLE_ISSUERS = new Set(["https://accounts.google.com", "accounts.google.com"]);
const CODE_PATTERN = /^[A-Za-z0-9._~/\-=]{10,600}$/;
const VERIFIER_PATTERN = /^[A-Za-z0-9\-._~]{43,128}$/;

function allowedOrigins(): string[] {
  const primary = Deno.env.get("APP_ORIGIN") ?? "http://localhost:5173";
  const extra = (Deno.env.get("GOOGLE_ALLOWED_ORIGINS") ?? "")
    .split(",")
    .map((value) => value.trim())
    .filter(Boolean);
  return Array.from(new Set([primary, ...extra]));
}

function responseHeaders(origin: string) {
  // Never reflect an origin that is not allow-listed: fall back to APP_ORIGIN
  // so a browser cannot read an error body from an arbitrary site.
  const allowedOrigin = allowedOrigins().includes(origin)
    ? origin
    : (Deno.env.get("APP_ORIGIN") ?? "http://localhost:5173");
  return {
    ...corsHeaders,
    "Access-Control-Allow-Origin": allowedOrigin,
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Cache-Control": "no-store",
  };
}

function json(origin: string, data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...responseHeaders(origin), "Content-Type": "application/json" },
  });
}

function fail(origin: string, message: string, status: number) {
  return json(origin, { error: message }, status);
}

function decodeJwtPayload(token: string): Record<string, unknown> | null {
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  try {
    const base64 = parts[1].replace(/-/g, "+").replace(/_/g, "/");
    const padded = base64 + "=".repeat((4 - (base64.length % 4)) % 4);
    const parsed = JSON.parse(atob(padded));
    return parsed && typeof parsed === "object" ? parsed as Record<string, unknown> : null;
  } catch {
    return null;
  }
}

Deno.serve(async (request) => {
  const origin = request.headers.get("origin") ?? "";
  const allowed = allowedOrigins();

  if (request.method === "OPTIONS") {
    return new Response("ok", { status: allowed.includes(origin) ? 200 : 403, headers: responseHeaders(origin) });
  }
  if (request.method !== "POST") return fail(origin, "Method not allowed.", 405);
  if (!allowed.includes(origin)) return fail(origin, "This origin is not allowed to use Google sign-in.", 403);

  const clientId = Deno.env.get("GOOGLE_CLIENT_ID");
  const clientSecret = Deno.env.get("GOOGLE_CLIENT_SECRET");
  if (!clientId || !clientSecret) {
    console.error("google-signin: GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET are not set");
    return fail(origin, "Google sign-in is not configured.", 500);
  }

  let body: Record<string, unknown> | null = null;
  try {
    body = await readJsonCapped(request, 65_536);
  } catch (error) {
    if (error instanceof Error && error.message === "Request is too large") {
      return fail(origin, "That Google sign-in request is invalid or has expired.", 413);
    }
    body = null;
  }
  const code = typeof body?.code === "string" ? body.code : "";
  const codeVerifier = typeof body?.codeVerifier === "string" ? body.codeVerifier : "";
  const nonce = typeof body?.nonce === "string" ? body.nonce : "";
  if (!CODE_PATTERN.test(code) || !VERIFIER_PATTERN.test(codeVerifier) || nonce.length < 16 || nonce.length > 256) {
    return fail(origin, "That Google sign-in request is invalid or has expired.", 400);
  }

  let tokenResponse: Response;
  try {
    tokenResponse = await fetch(GOOGLE_TOKEN_URL, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        code,
        client_id: clientId,
        client_secret: clientSecret,
        redirect_uri: `${origin}/login`,
        grant_type: "authorization_code",
        code_verifier: codeVerifier,
      }),
    });
  } catch (error) {
    console.error("google-signin: token endpoint unreachable", error instanceof Error ? error.message : "unknown");
    return fail(origin, "Google could not be reached. Try again in a moment.", 502);
  }

  const payload = await tokenResponse.json().catch(() => null) as { id_token?: string; error?: string } | null;
  if (!tokenResponse.ok || !payload?.id_token) {
    // Never log the code, the tokens or the client secret.
    console.error("google-signin: token exchange failed", tokenResponse.status, payload?.error ?? "unknown");
    return fail(origin, "That Google sign-in request is invalid or has expired.", 400);
  }

  // Supabase verifies the signature and nonce; this is a cheap guard against
  // accepting a token minted for another client, issuer or request.
  const claims = decodeJwtPayload(payload.id_token);
  const now = Math.floor(Date.now() / 1000);
  const invalid = !claims
    || claims.aud !== clientId
    || !GOOGLE_ISSUERS.has(String(claims.iss))
    || typeof claims.exp !== "number"
    || claims.exp <= now
    || claims.nonce !== nonce;
  if (invalid) {
    console.error("google-signin: rejected ID token claims");
    return fail(origin, "That Google sign-in is not valid for this app.", 400);
  }

  return json(origin, { idToken: payload.id_token });
});
