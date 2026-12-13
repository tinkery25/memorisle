import { jsonResponse, optionsResponse } from "../_shared/cors.ts";
import { errorResponse, jsonBody, requireAuth } from "../_shared/supabase.ts";

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") return optionsResponse();

  try {
    const { client } = await requireAuth(request);
    const body = await jsonBody(request);
    const quizId = String(body.quizId ?? "");
    const zoneId = String(body.zoneId ?? "");
    const answers = Array.isArray(body.answers) ? body.answers : [];
    const rawTime = Number(body.timeSpentSeconds ?? 0);
    const timeSpentSeconds = Number.isFinite(rawTime)
      ? Math.min(3600, Math.max(1, Math.floor(rawTime)))
      : 0;

    if (!quizId || !zoneId || answers.length !== 10) {
      throw new Error("A complete 10-question answer set is required");
    }

    const normalizedAnswers = answers.map((answer, index) => {
      if (
        !answer ||
        typeof answer !== "object" ||
        Number(answer.questionIndex) !== index ||
        typeof answer.selectedOption !== "string"
      ) {
        throw new Error("Answers must be submitted in question order");
      }

      return {
        questionIndex: index,
        selectedOption: answer.selectedOption,
      };
    });

    // The RPC re-reads the stored questions and computes the score inside the
    // same database transaction as every profile, reward, zone, and review
    // write. It also rejects quizzes the caller does not own and locked zones.
    const { data: result, error: resultError } = await client.rpc("submit_quiz_attempt", {
      p_quiz_id: quizId,
      p_zone_id: zoneId,
      p_answers: normalizedAnswers,
      p_time_spent_seconds: timeSpentSeconds,
    });
    if (resultError) throw resultError;

    return jsonResponse(result, 201);
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    return errorResponse(
      error,
      message.includes("Authentication")
        ? 401
        : message.toLowerCase().includes("energy")
          ? 409
          : message.toLowerCase().includes("locked")
            ? 409
            : 400,
    );
  }
});
