import { optionsResponse } from "../_shared/cors.ts";
import { jsonResponse } from "../_shared/gemini.ts";
import { contentLengthExceeds } from "../_shared/limits.ts";
import { generateQuizQuestions } from "../_shared/quizGeneration.ts";
import { fillQuizGenerationPrompt } from "../_shared/quizPrompts.ts";
import { normalizeQuizRequest } from "../_shared/quizValidation.ts";
import { consumeAiQuota, errorResponse, jsonBody, requireAuth } from "../_shared/supabase.ts";

// Legacy preview endpoint. The app uses `zone-quiz`, which reads the stored
// zone and never trusts client-supplied content. Keep this metered anyway.
const MAX_BODY_BYTES = 500_000;

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") return optionsResponse();
  try {
    if (contentLengthExceeds(request, MAX_BODY_BYTES)) {
      return errorResponse(new Error("That zone is too long"), 413);
    }
    const { client } = await requireAuth(request);
    const requestInput = normalizeQuizRequest(await jsonBody(request));
    await consumeAiQuota(client, "quiz-legacy", 20);
    const questions = await generateQuizQuestions(fillQuizGenerationPrompt(requestInput));
    return jsonResponse({
      questions: questions.map(({ id, prompt, options }) => ({ id, prompt, options })),
    });
  } catch (error) {
    return errorResponse(error, error instanceof Error && error.message.includes("Authentication") ? 401 : 500);
  }
});
