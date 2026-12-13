const apiKey = Deno.env.get("GEMINI_API_KEY");
// Google retires older models for new API keys ("no longer available to new
// users"), so pin a current model and allow an env override.
const textModel = Deno.env.get("GEMINI_MODEL") ?? "gemini-3.5-flash-lite";
const visionModel = Deno.env.get("GEMINI_VISION_MODEL") ?? "gemini-3.5-flash";

export type GeminiOptions = {
  /** Ask Gemini for guaranteed-parseable JSON matching this schema. */
  jsonSchema?: Record<string, unknown>;
  maxOutputTokens?: number;
};

const MAX_ATTEMPTS = 2;

export async function callGemini(
  prompt: string,
  mediaBase64?: string,
  mediaMimeType = "image/jpeg",
  options: GeminiOptions = {},
) {
  if (!apiKey) {
    console.error("GEMINI_API_KEY is not configured");
    throw new Error("The reading service is not configured");
  }
  const model = mediaBase64 ? visionModel : textModel;
  const parts = mediaBase64
    ? [{ text: prompt }, { inline_data: { mime_type: mediaMimeType, data: mediaBase64 } }]
    : [{ text: prompt }];

  const payload: Record<string, unknown> = { contents: [{ parts }] };
  if (options.jsonSchema) {
    payload.generationConfig = {
      responseMimeType: "application/json",
      responseSchema: options.jsonSchema,
      ...(options.maxOutputTokens ? { maxOutputTokens: options.maxOutputTokens } : {}),
    };
  } else if (options.maxOutputTokens) {
    payload.generationConfig = { maxOutputTokens: options.maxOutputTokens };
  }

  let lastFailure = "";
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt += 1) {
    const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });

    if (!response.ok) {
      const raw = await response.text().catch(() => "");
      let detail = raw;
      try {
        detail = JSON.parse(raw)?.error?.message ?? raw;
      } catch {
        // Keep the raw body when it is not JSON.
      }
      lastFailure = `Gemini request failed (${response.status}): ${String(detail).slice(0, 300)}`;
      console.error(lastFailure);

      // Rate limits and cold starts are transient. Wait and try again instead
      // of failing the learner's upload after one bad minute.
      const retryable = response.status === 429 || response.status === 503;
      if (retryable && attempt < MAX_ATTEMPTS) {
        const suggested = raw.match(/"retryDelay"\s*:\s*"(\d+(?:\.\d+)?)s"/);
        const waitMs = suggested ? Math.min(Number(suggested[1]) * 1000, 30_000) : attempt * 5_000;
        await new Promise((resolve) => setTimeout(resolve, waitMs));
        continue;
      }
      throw new Error("The reading service is busy. Try again.");
    }

    const result = await response.json();
    // Gemini 3 splits long answers across several parts; keep them all.
    const responseParts: Array<{ text?: unknown }> = result.candidates?.[0]?.content?.parts ?? [];
    const text = responseParts.map((part) => (typeof part.text === "string" ? part.text : "")).join("");
    if (text.length === 0) {
      console.error("Gemini returned an empty response");
      throw new Error("The reading service returned an empty response. Try again.");
    }
    const finishReason = result.candidates?.[0]?.finishReason;
    if (finishReason && finishReason !== "STOP") {
      console.error(`Gemini stopped early (${finishReason})`);
      throw new Error("The reading service stopped early. Try a shorter document.");
    }
    return text;
  }

  throw new Error("The reading service is busy. Try again.");
}

export { jsonResponse } from "./cors.ts";
