import { jsonResponse, optionsResponse } from "../_shared/cors.ts";
import { errorResponse, jsonBody, requireAuth, zoneFromRow } from "../_shared/supabase.ts";

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") return optionsResponse();
  try {
    const { client, user } = await requireAuth(request);
    const body = await jsonBody(request);
    const zoneId = String(body.zoneId ?? "");
    const { data, error } = await client
      .from("zones")
      .select("*, islands!inner(user_id)")
      .eq("id", zoneId)
      .eq("islands.user_id", user.id)
      .single();
    if (error) throw error;
    return jsonResponse(zoneFromRow(data));
  } catch (error) {
    return errorResponse(error, error instanceof Error && error.message.includes("Authentication") ? 401 : 500);
  }
});