import { supabase } from "./supabase";
import type {
  Dashboard,
  Island,
  IslandDetail,
  PracticeStartResult,
  Quiz,
  QuizAccess,
  QuizAnswerCheckResult,
  QuizAttemptInput,
  QuizAttemptResult,
  ReviewDue,
  UserProfile,
  Zone,
} from "./types";

type InvokeOptions = {
  method?: "GET" | "POST" | "PATCH";
  body?: unknown;
};

async function invoke<T>(functionName: string, options: InvokeOptions = {}): Promise<T> {
  if (!supabase) {
    throw new Error("Supabase is not configured. Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY.");
  }

  const { data, error } = await supabase.functions.invoke(functionName, {
    method: options.method ?? "POST",
    body: options.body as Record<string, unknown> | undefined,
  });

  if (error) throw new Error(await readFunctionError(error));
  return data as T;
}

/** `functions.invoke` hides the function's JSON error body inside `error.context`. */
async function readFunctionError(error: unknown) {
  const context = (error as { context?: Response }).context;
  if (context && typeof context.json === "function") {
    const payload = await context.json().catch(() => null) as { error?: unknown } | null;
    if (payload && typeof payload.error === "string") return payload.error;
  }
  return error instanceof Error ? error.message : "Request failed";
}

export function getDashboard() {
  return invoke<Dashboard>("dashboard", { method: "GET" });
}

export function getIslands() {
  return invoke<Island[]>("islands", { method: "GET" });
}

export function createIsland(input: {
  title: string;
  fileType: Island["fileType"];
  fileUrl?: string;
  extractedText?: string;
  extractedTextConfidence?: number;
  extractedTextWords?: Island["extractedTextWords"];
}) {
  return invoke<Island>("islands", { method: "POST", body: input });
}

export function getIsland(islandId: string) {
  return invoke<IslandDetail>("island-detail", { method: "POST", body: { islandId } });
}

export function updateIsland(
  islandId: string,
  input: { title?: string; extractedText?: string; textReviewed?: boolean; extractedTextWords?: Island["extractedTextWords"] },
) {
  return invoke<Island>("island-detail", { method: "PATCH", body: { islandId, ...input } });
}

export function generateIslandZones(islandId: string) {
  return invoke<IslandDetail>("island-generate-zones", { method: "POST", body: { islandId } });
}

export function getZone(zoneId: string) {
  return invoke<Zone>("zone-detail", { method: "POST", body: { zoneId } });
}

/**
 * TanStack Query's retry and React's development double-effects can fire the
 * same quiz request twice before the first returns. Share the in-flight promise
 * per zone so the Edge Function (and Gemini quota) is called once from a tab.
 */
const zoneQuizInFlight = new Map<string, Promise<Quiz>>();

export function generateZoneQuiz(zoneId: string) {
  const pending = zoneQuizInFlight.get(zoneId);
  if (pending) return pending;
  const request = invoke<Quiz>("zone-quiz", { method: "POST", body: { zoneId } }).finally(() => {
    zoneQuizInFlight.delete(zoneId);
  });
  zoneQuizInFlight.set(zoneId, request);
  return request;
}

export function createQuizAttempt(input: QuizAttemptInput) {
  return invoke<QuizAttemptResult>("quiz-attempts", { method: "POST", body: input });
}

/**
 * Records the first selected option for this question on the server and
 * returns whether it was right. Calling again for the same question returns
 * the same recorded result, so the UI never has to trust a local answer key.
 */
export async function checkQuizAnswer(input: {
  quizId: string;
  questionIndex: number;
  selectedOption: string;
}): Promise<QuizAnswerCheckResult> {
  if (!supabase) {
    throw new Error("Supabase is not configured. Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY.");
  }

  const { data, error } = await supabase.rpc("check_quiz_answer", {
    p_quiz_id: input.quizId,
    p_question_index: input.questionIndex,
    p_selected: input.selectedOption,
  });
  if (error) throw new Error(error.message || "Could not check that answer.");
  if (!data || typeof data !== "object" || typeof (data as QuizAnswerCheckResult).isCorrect !== "boolean") {
    throw new Error("Unexpected answer check response");
  }
  return data as QuizAnswerCheckResult;
}

/**
 * Pre-quiz access preview (migration 018). Applies the same passive refill as
 * submit so the out-of-energy screen and cost briefing agree with the charge.
 */
export async function getQuizAccess(zoneId: string): Promise<QuizAccess> {
  if (!supabase) {
    throw new Error("Supabase is not configured. Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY.");
  }
  const { data, error } = await supabase.rpc("get_quiz_access", { p_zone_id: zoneId });
  if (error) throw new Error(error.message || "Could not check energy for this quiz.");
  if (!data || typeof data !== "object" || typeof (data as QuizAccess).isFirstAttempt !== "boolean") {
    throw new Error("Unexpected quiz access response");
  }
  return data as QuizAccess;
}

/**
 * Records the out-of-energy "Start quiz" click once per user, zone and local
 * day. Best-effort telemetry: never blocks starting the quiz.
 */
export async function recordPracticeStart(zoneId: string): Promise<PracticeStartResult> {
  if (!supabase) return { recorded: false };
  const { data, error } = await supabase.rpc("record_practice_start", { p_zone_id: zoneId });
  if (error) throw new Error(error.message || "Could not record practice start.");
  return (data ?? { recorded: false }) as PracticeStartResult;
}

export function getProfile() {
  return invoke<UserProfile>("profile", { method: "GET" });
}

export function updateProfile(input: {
  dailyGoalMinutes?: number;
  timezone?: string;
  reminderTime?: string;
  notificationsEnabled?: boolean;
  onboarded?: boolean;
  displayName?: string;
}) {
  return invoke<UserProfile>("profile", { method: "PATCH", body: input });
}

export function getDueReviews() {
  return invoke<ReviewDue[]>("reviews-due", { method: "GET" });
}

export function refillEnergy() {
  return invoke<{ energy: number; energyLastRefill: string; nextRefillAt: string | null }>("energy-refill", { method: "POST" });
}

export function refillEnergyWithGems() {
  return invoke<{
    energy: number;
    energyLastRefill: string;
    gems: number;
    cost: number;
    energyRefillUsedToday: boolean;
    nextRefillAt: string | null;
  }>("energy-refill", { method: "POST", body: { method: "gems" } });
}

export function purchaseStreakFreeze() {
  return invoke<{ success: boolean; gems: number; streakFreezesAvailable: number; cost: number }>("streak-freeze", {
    method: "POST",
    body: { action: "buy" },
  });
}

export function claimDailyQuest(questId: string) {
  return invoke<{ questId: string; gems: number; rewardGems: number }>("claim-daily-quest", {
    method: "POST",
    body: { questId },
  });
}

export function extractPdfText(filePath: string) {
  return invoke<{ extractedText: string; confidence: number }>("extract-pdf-text", {
    method: "POST",
    body: { filePath },
  });
}

export function transcribeHandwritten(filePath: string, mimeType: string) {
  return invoke<{ extractedText: string; confidence: number; words: { word: string; confidence: number }[] }>("ocr-handwritten", {
    method: "POST",
    body: { filePath, mimeType },
  });
}

/** Transcribe an already-rendered page image (used for scanned PDFs). */
export function transcribeImage(imageBase64: string, mimeType = "image/jpeg") {
  return invoke<{ extractedText: string; confidence: number; words: { word: string; confidence: number }[] }>("ocr-handwritten", {
    method: "POST",
    body: { imageBase64, mimeType },
  });
}