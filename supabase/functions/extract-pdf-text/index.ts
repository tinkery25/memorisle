import { optionsResponse } from "../_shared/cors.ts";
import { callGemini, jsonResponse } from "../_shared/gemini.ts";
import { capText, contentLengthExceeds } from "../_shared/limits.ts";
import { consumeAiQuota, errorResponse, isOwnStoragePath, jsonBody, requireAuth } from "../_shared/supabase.ts";

const MAX_BODY_BYTES = 9_000_000;
const MAX_TEXT_CHARS = 200_000;

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") return optionsResponse();
  try {
    if (contentLengthExceeds(request, MAX_BODY_BYTES)) {
      return errorResponse(new Error("That file is too large"), 413);
    }

    const { client, user } = await requireAuth(request);
    const body = await jsonBody(request, 10_000_000);

    // Validate the storage path before spending AI quota on it.
    const filePath = body.filePath ? String(body.filePath) : null;
    if (filePath && !isOwnStoragePath(user.id, filePath)) {
      return errorResponse(new Error("fileUrl is invalid"));
    }

    await consumeAiQuota(client, "pdf", 20);

    let extractedText = "";
    let confidence = 0.98;

    if (filePath) {
      const { data, error } = await client.storage.from("documents").download(filePath);
      if (error) throw error;
      const bytes = new Uint8Array(await data.arrayBuffer());
      if (bytes.byteLength > MAX_BODY_BYTES) {
        return errorResponse(new Error("That document is too large"), 413);
      }
      let binary = "";
      for (let index = 0; index < bytes.length; index += 0x8000) {
        binary += String.fromCharCode(...bytes.subarray(index, index + 0x8000));
      }
      const raw = await callGemini(
        "Extract all readable text from this PDF for study review. Preserve headings, lists, equations, and paragraph order. Return JSON only with extractedText and confidence between 0 and 1.",
        btoa(binary),
        "application/pdf",
      );
      const parsed = JSON.parse(raw.replace(/^```(?:json)?\s*|\s*```$/gi, "").trim());
      extractedText = String(parsed.extractedText ?? "");
      const parsedConfidence = Number(parsed.confidence ?? confidence);
      confidence = Number.isFinite(parsedConfidence) ? Math.min(1, Math.max(0, parsedConfidence)) : confidence;
    } else {
      const text = capText(body.text, MAX_TEXT_CHARS);
      if (!text.trim()) throw new Error("That document is too long");
      extractedText = await callGemini(
        `Clean and preserve the following PDF text for study review. Return plain text only.\n\n${text}`,
      );
    }

    return jsonResponse({
      extractedText: extractedText.slice(0, 2_000_000),
      confidence,
    });
  } catch (error) {
    return errorResponse(error, error instanceof Error && error.message.includes("Authentication") ? 401 : 500);
  }
});
