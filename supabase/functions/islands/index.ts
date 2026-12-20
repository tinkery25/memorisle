import { jsonResponse, optionsResponse } from "../_shared/cors.ts";
import { islandStatsMap } from "../_shared/learning.ts";
import { errorResponse, islandFromRow, islandSummaryFromRow, isOwnStoragePath, jsonBody, requireAuth, sanitizeWords } from "../_shared/supabase.ts";

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") return optionsResponse();
  try {
    const { client, user } = await requireAuth(request);
    if (request.method === "GET") {
      const { data, error } = await client.from("islands").select("id,title,file_type,file_url,extracted_text_confidence,text_reviewed,total_zones,mastered_zones,progress_percentage,created_at").eq("user_id", user.id).order("created_at", { ascending: false });
      if (error) throw error;
      const rows = data ?? [];
      const islandIds = rows.map((row) => String(row.id));
      const zonesResult = islandIds.length
        ? await client.from("zones").select("id,island_id,status,mastery_score").in("island_id", islandIds)
        : { data: [], error: null };
      if (zonesResult.error) throw zonesResult.error;
      const zoneIds = (zonesResult.data ?? []).map((row) => String(row.id));
      const schedulesResult = zoneIds.length
        ? await client.from("review_schedule").select("zone_id,next_review_date").in("zone_id", zoneIds)
        : { data: [], error: null };
      if (schedulesResult.error) throw schedulesResult.error;
      const stats = islandStatsMap(zonesResult.data ?? [], schedulesResult.data ?? []);
      return jsonResponse(rows.map((row) => islandSummaryFromRow(row, stats.get(String(row.id)))));
    }
    if (request.method !== "POST") return errorResponse(new Error("Method not allowed"), 405);

    const body = await jsonBody(request, 6_000_000);
    const title = typeof body.title === "string" ? body.title.trim().slice(0, 200) : "";
    if (!title) return errorResponse(new Error("title is required"));
    if (!["pdf", "image", "handwritten"].includes(String(body.fileType))) {
      return errorResponse(new Error("fileType is invalid"));
    }

    const fileUrl = typeof body.fileUrl === "string" && body.fileUrl ? body.fileUrl : null;
    if (fileUrl && !isOwnStoragePath(user.id, fileUrl)) {
      return errorResponse(new Error("fileUrl is invalid"));
    }

    const extractedText = typeof body.extractedText === "string"
      ? body.extractedText.slice(0, 2_000_000)
      : null;
    const extractedTextWords = Array.isArray(body.extractedTextWords)
      ? sanitizeWords(body.extractedTextWords)
      : null;
    const confidenceRaw = Number(body.extractedTextConfidence ?? 0);
    const confidence = Number.isFinite(confidenceRaw)
      ? Math.min(1, Math.max(0, confidenceRaw))
      : null;

    const { data, error } = await client.from("islands").insert({
      user_id: user.id,
      title,
      file_type: body.fileType,
      file_url: fileUrl,
      extracted_text: extractedText,
      extracted_text_confidence: confidence,
      extracted_text_words: extractedTextWords,
      text_reviewed: false,
    }).select("*").single();
    if (error) throw error;
    return jsonResponse(islandFromRow(data), 201);
  } catch (error) {
    return errorResponse(error, error instanceof Error && error.message.includes("Authentication") ? 401 : 500);
  }
});
