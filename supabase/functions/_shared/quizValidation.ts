const DIFFICULTIES = new Set([
  "remember",
  "understand",
  "apply",
  "analyze",
  "evaluate",
  "create",
]);

export type QuizDifficulty =
  "remember" | "understand" | "apply" | "analyze" | "evaluate" | "create";

export type ValidatedQuizQuestion = {
  id: string;
  prompt: string;
  options: string[];
  correctOption: number;
  explanation: string;
  difficulty: QuizDifficulty;
};

export type QuizGenerationRequest = {
  subject: string;
  zoneTitle: string;
  zoneContent: string;
  masteryLevel: number;
};

export function normalizeQuizRequest(body: unknown): QuizGenerationRequest {
  const input =
    body && typeof body === "object" ? (body as Record<string, unknown>) : {};
  const zoneContentRaw = input.zone_content ?? input.chunkText;
  const zoneContent = typeof zoneContentRaw === "string"
    ? zoneContentRaw.slice(0, 200_000)
    : "";

  if (!zoneContent.trim()) {
    throw new Error("zone_content is required");
  }

  const subject =
    typeof input.subject === "string" && input.subject.trim()
      ? input.subject.trim()
      : "general study";
  const zoneTitle =
    typeof input.zone_title === "string" && input.zone_title.trim()
      ? input.zone_title.trim()
      : typeof input.zoneTitle === "string" && input.zoneTitle.trim()
        ? input.zoneTitle.trim()
        : "Study zone";
  const masteryLevel = Math.min(
    100,
    Math.max(0, Number(input.mastery_level ?? input.masteryLevel ?? 0) || 0),
  );

  return { subject, zoneTitle, zoneContent, masteryLevel };
}


export function parseQuizResponse(raw: string): ValidatedQuizQuestion[] {
  const json = raw.replace(/^```(?:json)?\s*|\s*```$/gi, "").trim();
  const parsed = JSON.parse(json);
  const questions = Array.isArray(parsed) ? parsed : parsed?.questions;

  if (!Array.isArray(questions) || questions.length !== 10) {
    throw new Error("Gemini must return exactly 10 quiz questions");
  }

  return questions.map((question, index) => {
    if (
      !question ||
      typeof question.question !== "string" ||
      !Array.isArray(question.options) ||
      question.options.length !== 4 ||
      question.options.some((option: unknown) => typeof option !== "string") ||
      typeof question.correct_answer !== "string" ||
      typeof question.explanation !== "string" ||
      typeof question.difficulty !== "string" ||
      !DIFFICULTIES.has(question.difficulty)
    ) {
      throw new Error(
        `Quiz question ${index + 1} does not match the required format`,
      );
    }

    const correctOption = question.options.indexOf(question.correct_answer);
    if (correctOption < 0) {
      throw new Error(
        `Quiz question ${index + 1} has no matching correct answer`,
      );
    }

    return {
      id: `q-${index + 1}`,
      prompt: question.question,
      options: question.options,
      correctOption,
      explanation: question.explanation,
      difficulty: question.difficulty as QuizDifficulty,
    };
  });
}

export function validateStoredQuizQuestions(input: unknown): ValidatedQuizQuestion[] {
  if (!Array.isArray(input) || input.length !== 10) {
    throw new Error("Stored quiz must contain exactly 10 questions");
  }

  return input.map((question, index) => {
    if (
      !question ||
      typeof question !== "object" ||
      typeof question.id !== "string" ||
      typeof question.prompt !== "string" ||
      !Array.isArray(question.options) ||
      question.options.length !== 4 ||
      question.options.some((option: unknown) => typeof option !== "string") ||
      typeof question.correctOption !== "number" ||
      !Number.isInteger(question.correctOption) ||
      question.correctOption < 0 ||
      question.correctOption > 3 ||
      typeof question.explanation !== "string"
    ) {
      throw new Error(`Stored quiz question ${index + 1} does not match the required format`);
    }
    const difficulty = "difficulty" in question && typeof question.difficulty === "string"
      ? question.difficulty
      : undefined;
    if (difficulty && !DIFFICULTIES.has(difficulty)) {
      throw new Error(`Stored quiz question ${index + 1} has an invalid difficulty`);
    }
    return {
      id: question.id,
      prompt: question.prompt,
      options: question.options,
      correctOption: question.correctOption,
      explanation: question.explanation,
      difficulty: difficulty as QuizDifficulty | undefined,
    };
  });
}