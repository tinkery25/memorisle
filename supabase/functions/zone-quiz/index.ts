import { optionsResponse } from "../_shared/cors.ts";
import { jsonResponse } from "../_shared/gemini.ts";
import { generateQuizQuestions } from "../_shared/quizGeneration.ts";
import { fillQuizGenerationPrompt } from "../_shared/quizPrompts.ts";
import { normalizeQuizRequest } from "../_shared/quizValidation.ts";
import {
  consumeAiQuota,
  errorResponse,
  jsonBody,
  requireAuth,
  serviceClient,
} from "../_shared/supabase.ts";

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") return optionsResponse();
  try {
    const { client, user } = await requireAuth(request);
    const body = await jsonBody(request);
    const zoneId = String(body.zoneId ?? "");
    if (!zoneId) throw new Error("Study zone was not found");

    const { data: zone, error: zoneError } = await client
      .from("zones")
      .select("*, islands!inner(id,title,user_id)")
      .eq("id", zoneId)
      .eq("islands.user_id", user.id)
      .single();
    if (zoneError) throw zoneError;

    // The definer RPC strips correctOption before the payload leaves the
    // database, so the browser never receives the answer key.
    const { data: existing, error: existingError } = await client.rpc("get_zone_quiz", {
      p_zone_id: zoneId,
    });
    if (existingError) throw existingError;
    if (existing) return jsonResponse(existing);

    const zoneContent = String(zone.chunk_text ?? "");
    if (zoneContent.length > 200_000) {
      throw new Error("That zone is too long to turn into a quiz");
    }

    await consumeAiQuota(client, "quiz", 40);

    const requestInput = normalizeQuizRequest({
      subject: zone.islands?.title ?? "general study",
      zone_title: zone.title,
      zone_content: zoneContent,
      mastery_level: zone.mastery_score ?? 0,
    });
    const questions = await generateQuizQuestions(fillQuizGenerationPrompt(requestInput));

    // Persisting a quiz needs the service role: the browser must never be able
    // to supply its own questions or answer key.
    const admin = serviceClient();
    const { data: quizId, error: saveError } = await admin.rpc("save_generated_quiz", {
      p_user_id: user.id,
      p_zone_id: zoneId,
      p_questions: questions,
    });
    if (saveError) throw saveError;

    return jsonResponse({
      id: String(quizId),
      zoneId,
      // The key and the explanation stay on the server. Explanations usually
      // name the right answer, so sending them early defeats the key strip.
      questions: questions.map(({ id, prompt, options }) => ({ id, prompt, options })),
    });
  } catch (error) {
    return errorResponse(
      error,
      error instanceof Error && error.message.includes("Authentication") ? 401 : 400,
    );
  }
});
