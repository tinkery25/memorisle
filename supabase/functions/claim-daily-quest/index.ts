import { jsonResponse, optionsResponse } from "../_shared/cors.ts";
import { errorResponse, jsonBody, requireAuth } from "../_shared/supabase.ts";

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") return optionsResponse();
  try {
    const { client } = await requireAuth(request);
    const body = await jsonBody(request);
    const questId = String(body.questId ?? "");
    if (!questId) throw new Error("questId is required");

    const { data, error } = await client.rpc("claim_daily_quest", { p_quest_id: questId });
    if (error) throw error;
    return jsonResponse(data);
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    return errorResponse(
      error,
      message.includes("Authentication") ? 401 : 409,
    );
  }
});
