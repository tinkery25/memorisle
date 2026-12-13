import { optionsResponse } from "../_shared/cors.ts";
import { callGemini, jsonResponse } from "../_shared/gemini.ts";
import {
  consumeAiQuota,
  errorResponse,
  getIslandStats,
  islandFromRow,
  jsonBody,
  requireAuth,
  zoneFromRow,
} from "../_shared/supabase.ts";

function parseZones(raw: string) {
  const cleaned = raw.replace(/^```(?:json)?\s*|\s*```$/gi, "").trim();
  const parsed = JSON.parse(cleaned);
  const zones = Array.isArray(parsed) ? parsed : parsed.zones;
  if (!Array.isArray(zones) || zones.length < 1 || zones.length > 15) throw new Error("Gemini returned an invalid zone map");
  return zones.map((zone, index) => {
    if (!zone || typeof zone.title !== "string" || typeof zone.chunkText !== "string") {
      throw new Error(`Zone ${index + 1} is invalid`);
    }
    return { title: zone.title.trim(), chunkText: zone.chunkText.trim() };
  });
}

const ZONE_MAP_SCHEMA = {
  type: "ARRAY",
  minItems: 5,
  maxItems: 15,
  items: {
    type: "OBJECT",
    properties: {
      title: { type: "STRING", description: "Short, specific zone title" },
      chunkText: { type: "STRING", description: "Self-contained study notes for this zone" },
    },
    required: ["title", "chunkText"],
    propertyOrdering: ["title", "chunkText"],
  },
};

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") return optionsResponse();
  try {
    const { client, user } = await requireAuth(request);
    const body = await jsonBody(request);
    const islandId = String(body.islandId ?? "");
    if (!islandId) throw new Error("islandId is required");

    const { data: island, error: islandError } = await client
      .from("islands")
      .select("*")
      .eq("id", islandId)
      .eq("user_id", user.id)
      .single();
    if (islandError) throw islandError;
    if (!island.extracted_text?.trim() || !island.text_reviewed) {
      throw new Error("Review the extracted notes before generating zones");
    }

    const notes = String(island.extracted_text).slice(0, 200_000);
    await consumeAiQuota(client, "zones", 10);

    const raw = await callGemini(
      `Create a focused study map from the notes below.

Rules:
- Return 5 to 15 zones ordered from foundations to harder material.
- Each chunkText must be self-contained: a learner should understand it without the rest of the document. Preserve definitions, formulas, worked steps and examples.
- If the notes contain practice questions, past-paper questions or multiple-choice items, keep every question together with its options, its marked correct answer and any explanation. Never split a question from its answer.
- Do not invent an answer that is not in the notes. If an answer is missing, keep the question and state that the answer is not given.
- Cover the whole document; do not drop chapters.

Notes:

${notes}`,
      undefined,
      "image/jpeg",
      { jsonSchema: ZONE_MAP_SCHEMA, maxOutputTokens: 16_384 },
    );
    const zoneInput = parseZones(raw);

    const { data: zones, error: zoneError } = await client.rpc("replace_island_zones", {
      p_island_id: islandId,
      p_zones: zoneInput,
    });
    if (zoneError) throw zoneError;

    const { data: updated, error: updateError } = await client
      .from("islands")
      .select("*")
      .eq("id", islandId)
      .eq("user_id", user.id)
      .single();
    if (updateError) throw updateError;

    return jsonResponse({
      ...islandFromRow(updated, await getIslandStats(client, islandId)),
      zones: (zones ?? []).map(zoneFromRow),
    });
  } catch (error) {
    return errorResponse(
      error,
      error instanceof Error && error.message.includes("Authentication") ? 401 : 400,
    );
  }
});
