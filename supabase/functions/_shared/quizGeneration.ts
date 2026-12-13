import { callGemini } from "./gemini.ts";
import { QUIZ_RESPONSE_SCHEMA } from "./quizPrompts.ts";
import { parseQuizResponse } from "./quizValidation.ts";

/**
 * Generates a quiz and retries once if the model returns a structurally valid
 * but unusable answer (for example `correct_answer` not matching any option).
 */
export async function generateQuizQuestions(prompt: string) {
  let lastError: unknown = new Error("Quiz generation failed");
  for (let attempt = 1; attempt <= 2; attempt += 1) {
    const raw = await callGemini(prompt, undefined, "image/jpeg", {
      jsonSchema: QUIZ_RESPONSE_SCHEMA,
      maxOutputTokens: 16_384,
    });
    try {
      return parseQuizResponse(raw);
    } catch (error) {
      lastError = error;
    }
  }
  throw lastError;
}
