import { optionsResponse } from "../_shared/cors.ts";
import { callGemini, jsonResponse } from "../_shared/gemini.ts";
import { contentLengthExceeds } from "../_shared/limits.ts";
import { consumeAiQuota, errorResponse, isOwnStoragePath, jsonBody, requireAuth } from "../_shared/supabase.ts";

const MAX_BODY_BYTES = 9_000_000;
const MAX_IMAGE_BASE64 = 8_000_000;
const ALLOWED_MIME = new Set(["image/jpeg", "image/png", "image/webp", "image/heic", "image/heif", "application/pdf"]);

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") return optionsResponse();
  try {
    if (contentLengthExceeds(request, MAX_BODY_BYTES)) {
      return errorResponse(new Error("That file is too large"), 413);
    }

    const { client, user } = await requireAuth(request);
    const body = await jsonBody(request, 10_000_000);
    let imageBase64 = typeof body.imageBase64 === "string" ? body.imageBase64 : "";

    if (!imageBase64 && body.filePath) {
      const filePath = String(body.filePath);
      if (!isOwnStoragePath(user.id, filePath)) {
        return errorResponse(new Error("fileUrl is invalid"));
      }
      const { data, error } = await client.storage.from("documents").download(filePath);
      if (error) throw error;
      const bytes = new Uint8Array(await data.arrayBuffer());
      if (bytes.byteLength > MAX_IMAGE_BASE64) {
        return errorResponse(new Error("That image is too large"), 413);
      }
      let binary = "";
      for (let index = 0; index < bytes.length; index += 0x8000) {
        binary += String.fromCharCode(...bytes.subarray(index, index + 0x8000));
      }
      imageBase64 = btoa(binary);
    }

    if (!imageBase64) throw new Error("An image is required");
    if (imageBase64.length > MAX_IMAGE_BASE64) {
      return errorResponse(new Error("That image is too large"), 413);
    }

    const mimeType = String(body.mimeType ?? "image/jpeg");
    if (!ALLOWED_MIME.has(mimeType)) {
      throw new Error("Unsupported file type");
    }

    await consumeAiQuota(client, "ocr", 20);

    const raw = await callGemini(
      "Transcribe this handwritten study note exactly. Return JSON only with extractedText and words, where words is an array of {word, confidence} and confidence is between 0 and 1.",
      imageBase64,
      mimeType,
    );
    const cleaned = raw.replace(/^```(?:json)?\s*|\s*```$/gi, "").trim();
    const parsed = JSON.parse(cleaned);
    const words = Array.isArray(parsed.words) ? parsed.words.slice(0, 50_000) : [];
    const confidence = words.length
      ? words.reduce((sum: number, word: { confidence?: number }) => sum + Number(word.confidence ?? 0), 0) / words.length
      : 0.86;
    return jsonResponse({
      extractedText: String(parsed.extractedText ?? "").slice(0, 2_000_000),
      words,
      confidence: Math.min(1, Math.max(0, confidence)),
    });
  } catch (error) {
    return errorResponse(error, error instanceof Error && error.message.includes("Authentication") ? 401 : 500);
  }
});
