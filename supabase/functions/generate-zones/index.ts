import { optionsResponse } from "../_shared/cors.ts";
import { callGemini, jsonResponse } from "../_shared/gemini.ts";
import { capText, contentLengthExceeds } from "../_shared/limits.ts";
import { consumeAiQuota, errorResponse, jsonBody, requireAuth } from "../_shared/supabase.ts";

// Legacy preview endpoint. The app uses `island-generate-zones`, which reads
// the stored island. Keep this metered anyway.
const MAX_BODY_BYTES = 500_000;

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") return optionsResponse();
  try {
    if (contentLengthExceeds(request, MAX_BODY_BYTES)) {
      return errorResponse(new Error("That document is too long"), 413);
    }
    const { client } = await requireAuth(request);
    const body = await jsonBody(request);
    const extractedText = capText(body.extractedText, 200_000);
    if (!extractedText.trim()) throw new Error("That document is too long");

    await consumeAiQuota(client, "zones-legacy", 20);

    const raw = await callGemini(
      `Detect 5-15 meaningful chapters or sections in the study text below. Return JSON array only, each item with title and chunkText.\n\n${extractedText}`,
    );
    return jsonResponse({ zones: JSON.parse(raw.replace(/^```json\s*|\s*```$/g, "")) });
  } catch (error) {
    return errorResponse(error, error instanceof Error && error.message.includes("Authentication") ? 401 : 500);
  }
});
