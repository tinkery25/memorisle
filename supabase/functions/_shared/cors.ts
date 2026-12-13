// Edge Functions are called from the app origin. Set APP_ORIGIN in production
// (for example https://app.memorisle.example). Without it, local development
// defaults to the Vite dev server rather than a wildcard.
const appOrigin = Deno.env.get("APP_ORIGIN") ?? "http://localhost:5173";

export const corsHeaders = {
  "Access-Control-Allow-Origin": appOrigin,
  "Vary": "Origin",
  "Access-Control-Allow-Methods": "GET, POST, PATCH, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

export function optionsResponse() {
  return new Response("ok", { headers: corsHeaders });
}

/**
 * JSON response with the CORS headers the browser needs on the *actual*
 * response, not only on the preflight. `Response.json()` does not add them,
 * which makes cross-origin calls fail with "Failed to send a request to the
 * Edge Function".
 */
export function jsonResponse(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}
