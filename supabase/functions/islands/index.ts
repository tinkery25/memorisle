import { jsonResponse, optionsResponse } from "../_shared/cors.ts";
import { errorResponse, getIslandStats, islandFromRow, requireAuth } from "../_shared/supabase.ts";

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") return optionsResponse();
  try {
    const { client, user } = await requireAuth(request);
    if (request.method === "GET") {
      const { data, error } = await client.from("islands").select("*").eq("user_id", user.id).order("created_at", { ascending: false });
      if (error) throw error;
      return jsonResponse(await Promise.all((data ?? []).map(async (row) => islandFromRow(row, await getIslandStats(client, row.id)))));
    }
    if (request.method !== "POST") return errorResponse(new Error("Method not allowed"), 405);

    const body = await request.json().catch(() => ({})) as Record<string, unknown>;
    const title = typeof body.title === "string" ? body.title.trim().slice(0, 200) : "";
    if (!title) return errorResponse(new Error("title is required"));
    if (!["pdf", "image", "handwritten"].includes(String(body.fileType))) {
      return errorResponse(new Error("fileType is invalid"));
    }

    const fileUrl = typeof body.fileUrl === "string" && body.fileUrl ? body.fileUrl : null;
    if (fileUrl && !new RegExp(`^${user.id}/[A-Za-z0-9._/-]+$`).test(fileUrl)) {
      return errorResponse(new Error("fileUrl is invalid"));
    }

    const extractedText = typeof body.extractedText === "string"
      ? body.extractedText.slice(0, 2_000_000)
      : null;
    const extractedTextWords = Array.isArray(body.extractedTextWords)
      ? body.extractedTextWords.slice(0, 50_000)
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
