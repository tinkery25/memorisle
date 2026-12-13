import { jsonResponse, optionsResponse } from "../_shared/cors.ts";
import { errorResponse, jsonBody, requireAuth } from "../_shared/supabase.ts";

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") return optionsResponse();
  try {
    const { client } = await requireAuth(request);
    const body = await jsonBody(request);
    const action = String(body.action ?? "buy");
    if (action !== "buy") throw new Error("Unsupported streak-freeze action");

    const { data, error } = await client.rpc("purchase_streak_freeze");
    if (error) throw error;
    return jsonResponse({ success: true, ...data });
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    return errorResponse(
      error,
      message.includes("Authentication") ? 401 : 409,
    );
  }
});
