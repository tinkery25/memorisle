import { createClient, type SupabaseClient, type User } from "https://esm.sh/@supabase/supabase-js@2.120.0";
import { corsHeaders } from "./cors.ts";

export type AuthContext = {
  client: SupabaseClient;
  user: User;
};

export async function requireAuth(request: Request): Promise<AuthContext> {
  const authorization = request.headers.get("Authorization");
  if (!authorization?.startsWith("Bearer ")) {
    throw new Error("Authentication is required");
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  if (!supabaseUrl || !anonKey) throw new Error("Supabase environment is not configured");

  const token = authorization.slice(7);
  const client = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: authorization } },
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });

  // `getClaims` checks exp and verifies an asymmetric JWT locally against the
  // project's JWKS, so the usual request skips the round trip to GoTrue that
  // `getUser` makes every time. Symmetric projects fall back to the auth
  // server inside getClaims. Only the few fields the functions use are built
  // into the user object.
  let claims: Record<string, unknown> | undefined;
  let claimsError: unknown;
  try {
    if (typeof client.auth.getClaims === "function") {
      const { data, error } = await client.auth.getClaims(token);
      claims = data?.claims as Record<string, unknown> | undefined;
      claimsError = error;
    } else {
      claimsError = new Error("getClaims is unavailable");
    }
  } catch (error) {
    claimsError = error;
  }
  if (!claimsError && claims && typeof claims.sub === "string" && claims.sub) {
    const user = {
      id: claims.sub,
      email: typeof claims.email === "string" ? claims.email : undefined,
      user_metadata: claims.user_metadata && typeof claims.user_metadata === "object"
        ? claims.user_metadata
        : {},
    } as User;
    return { client, user };
  }

  const { data, error } = await client.auth.getUser(token);
  if (error || !data.user) throw new Error("Authentication is required");
  return { client, user: data.user };
}

/** Service-role client for the two places that must bypass RLS: quiz save and
 * account deletion. Never expose this key to the browser. */
export function serviceClient() {
  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!supabaseUrl || !serviceKey) {
    throw new Error("Supabase service environment is not configured");
  }
  return createClient(supabaseUrl, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

/** Consume one unit of a per-user AI budget before calling Gemini. */
export async function consumeAiQuota(
  client: SupabaseClient,
  kind: string,
  limit: number,
) {
  const { error } = await client.rpc("consume_ai_quota", {
    p_kind: kind,
    p_limit: limit,
  });
  if (error) throw error;
}

const SAFE_MESSAGES = [
  /^Authentication is required/,
  /^A complete 10-question answer set is required/,
  /^Answers must be submitted in question order/,
  /out of energy/i,
  /^Quiz was not found/,
  /^Study zone was not found/,
  /^Study profile was not found/,
  /^Quest was not found/,
  /already claimed/i,
  /^That quest has expired/,
  /not complete yet/i,
  /^Review the extracted notes/,
  /^Tell us what to call you/,
  /^An image is required/,
  /^That (file|image|document|zone) is too large/,
  /^That document is too long/,
  /^That zone is too long/,
  /^Unsupported file type/,
  /^Daily AI limit reached/,
  /^title is required/,
  /^fileType is invalid/,
  /^fileUrl is invalid/,
  /^islandId is required/,
  /^zone_content is required/,
  /dailyGoalMinutes must be between/,
  /^Choose a valid timezone/,
  /^reminderTime must look like/,
  /^This zone is still locked/,
  /^A quiz must contain exactly 10 questions/,
  /^Nothing to update/,
  /^Energy is already full/,
  /^You have already refilled energy today/,
  /^Refilling energy costs/,
  /^Request is too large/,
  /^Gemini returned an invalid zone map/,
  /^Zone \d+ is invalid/,
  /^The reading service/,
];

function publicMessage(message: string, status: number) {
  if (status === 401) return "Sign in to continue.";
  if (status === 413) return "That file is too large.";
  // A quota message carries more useful copy than the generic 429 text.
  if (SAFE_MESSAGES.some((pattern) => pattern.test(message))) return message;
  if (status === 429) return "Too many requests. Try again shortly.";
  if (status >= 500) return "Something went wrong. Try again.";
  return "Request failed.";
}

export function errorResponse(error: unknown, status = 400) {
  const message = errorMessage(error);
  const requestId = crypto.randomUUID();
  // Log the error code only: full DB messages can embed submitted values
  // (emails, ids) via details/hint fields.
  const code = error && typeof error === "object" && "code" in error
    ? String((error as Record<string, unknown>).code).slice(0, 32)
    : null;
  console.error(JSON.stringify({ requestId, status, code }));

  const finalStatus = /limit reached/i.test(message) ? 429 : status;
  return new Response(
    JSON.stringify({ error: publicMessage(message, finalStatus), requestId }),
    { status: finalStatus, headers: { ...corsHeaders, "Content-Type": "application/json" } },
  );
}

/** PostgREST errors are plain objects, not `Error` instances. */
function errorMessage(error: unknown) {
  if (error instanceof Error) return error.message;
  if (typeof error === "string") return error;
  if (error && typeof error === "object") {
    const record = error as Record<string, unknown>;
    const parts = [record.message, record.details, record.hint]
      .filter((part): part is string => typeof part === "string" && part.length > 0);
    if (parts.length) return parts.join(" - ");
  }
  return "Request failed";
}

/**
 * Read a JSON body with a hard streamed byte cap. The Content-Length header
 * alone is not a limit (chunked requests omit it), so count bytes as they
 * arrive and abort past the cap instead of buffering unbounded input.
 */
export async function readJsonCapped(request: Request, maxBytes = 65_536): Promise<Record<string, unknown>> {
  const reader = request.body?.getReader();
  if (!reader) return {};
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.length;
    if (total > maxBytes) {
      await reader.cancel().catch(() => {});
      throw new Error("Request is too large");
    }
    chunks.push(value);
  }
  if (total === 0) return {};
  const merged = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) { merged.set(chunk, offset); offset += chunk.length; }
  const parsed: unknown = JSON.parse(new TextDecoder().decode(merged));
  return parsed && typeof parsed === "object" ? parsed as Record<string, unknown> : {};
}

export async function jsonBody(request: Request, maxBytes = 65_536) {
  try {
    return await readJsonCapped(request, maxBytes);
  } catch (error) {
    if (error instanceof Error && error.message === "Request is too large") throw error;
    return {};
  }
}

/** True only for `<userId>/<file...>` paths with no traversal segments. */
export function isOwnStoragePath(userId: string, path: string): boolean {
  const segments = path.split("/");
  return segments[0] === userId
    && segments.length >= 2
    && segments.every((segment) => segment.length > 0 && segment !== "." && segment !== "..");
}

/** Validate OCR word entries before they are stored/rendered. */
export function sanitizeWords(value: unknown): Array<{ word: string; confidence: number }> {
  if (!Array.isArray(value)) return [];
  const words: Array<{ word: string; confidence: number }> = [];
  for (const entry of value.slice(0, 50_000)) {
    if (!entry || typeof entry !== "object") continue;
    const record = entry as Record<string, unknown>;
    if (typeof record.word !== "string") continue;
    const word = record.word.slice(0, 100);
    if (!word) continue;
    const confidence = Number(record.confidence ?? 0);
    words.push({ word, confidence: Number.isFinite(confidence) ? Math.min(1, Math.max(0, confidence)) : 0 });
  }
  return words;
}

export async function ensureProfile(client: SupabaseClient, user: User) {
  // The auth trigger creates both rows on signup, so nearly every call is a
  // returning learner: one read instead of two upserts plus a select. A
  // missing row takes the create path below, still with DO NOTHING on
  // conflict (the client holds no UPDATE privilege on identity columns).
  const { data: existing, error: readError } = await client
    .from("user_profiles")
    .select("*")
    .eq("user_id", user.id)
    .maybeSingle();
  if (readError) throw readError;
  if (existing) return existing;

  // Self-heal only for a real, unbanned Auth user. A deleted account's token
  // otherwise passes the local JWT check until expiry and would resurrect
  // ghost public rows here.
  const { data: authUser, error: authError } = await serviceClient().auth.admin.getUserById(user.id);
  if (authError || !authUser.user || authUser.user.banned_until) {
    throw new Error("Authentication is required");
  }

  const { error: userError } = await client.from("users").upsert({
    id: user.id,
    email: user.email ?? `${user.id}@memorisle.local`,
    full_name: user.user_metadata?.full_name ?? user.user_metadata?.name ?? null,
  }, { onConflict: "id", ignoreDuplicates: true });
  if (userError) throw userError;

  const { error: profileError } = await client.from("user_profiles").upsert({
    user_id: user.id,
  }, { onConflict: "user_id", ignoreDuplicates: true });
  if (profileError) throw profileError;

  const { data, error } = await client
    .from("user_profiles")
    .select("*")
    .eq("user_id", user.id)
    .single();
  if (error) throw error;
  return data;
}

const ENERGY_FULL = 5;

/**
 * Energy is earned back one point every six hours. The RPC does the write as a
 * definer so the browser cannot set its own energy value.
 */
export async function refillEnergyIfDue(
  client: SupabaseClient,
  _userId: string,
  row: Record<string, unknown>,
) {
  if (Number(row.energy ?? 0) >= ENERGY_FULL) return row;

  const { data, error } = await client.rpc("refill_energy");
  if (error) throw error;
  return (data as Record<string, unknown> | null) ?? row;
}

/** Whether the learner has already used the once-per-local-day gem refill. */
export async function hasRefilledEnergyToday(
  client: SupabaseClient,
  userId: string,
  timezone: string,
) {
  const { data, error } = await client
    .from("gem_transactions")
    .select("created_at")
    .eq("user_id", userId)
    .eq("reason", "energy_refill")
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw error;
  if (!data?.created_at) return false;
  const today = localDateString(new Date(), timezone);
  return localDateString(new Date(String(data.created_at)), timezone) === today;
}

export function profileFromRow(row: Record<string, unknown>) {
  return {
    userId: row.user_id,
    displayName: displayNameFromRow(row.display_name),
    xp: Number(row.xp ?? 0),
    level: Number(row.level ?? 1),
    currentStreak: Number(row.current_streak ?? 0),
    longestStreak: Number(row.longest_streak ?? 0),
    lastStudyDate: row.last_study_date ?? null,
    energy: Number(row.energy ?? 0),
    energyLastRefill: row.energy_last_refill,
    energyRefillCost: 40,
    gems: Number(row.gems ?? 0),
    streakFreezesAvailable: Number(row.streak_freezes_available ?? 0),
    dailyGoalMinutes: Number(row.daily_goal_minutes ?? 20),
    todayStudySeconds: Number(row.today_study_seconds ?? 0),
    timezone: String(row.timezone ?? "UTC"),
    reminderTime: timeFromRow(row.reminder_time),
    notificationsEnabled: Boolean(row.notifications_enabled),
    onboarded: Boolean(row.onboarded),
  };
}

function timeFromRow(value: unknown) {
  const text = typeof value === "string" ? value : "";
  const match = text.match(/^(\d{2}):(\d{2})/);
  return match ? `${match[1]}:${match[2]}` : "19:00";
}

function displayNameFromRow(value: unknown) {
  if (typeof value !== "string") return null;
  const name = value.replace(/\s+/g, " ").trim().slice(0, 40);
  return name || null;
}

export function zoneFromRow(row: Record<string, unknown>) {
  return {
    id: row.id,
    islandId: row.island_id,
    zoneOrder: Number(row.zone_order ?? 0),
    title: row.title,
    chunkText: row.chunk_text,
    status: row.status,
    unlockThreshold: Number(row.unlock_threshold ?? 70),
    masteryScore: Number(row.mastery_score ?? 0),
    nextReviewDate: row.next_review_date ?? null,
    reviewDue: Boolean(row.review_due),
  };
}

export function islandFromRow(row: Record<string, unknown>, stats?: { totalZones?: number; masteredZones?: number; nextReviewDue?: string | null }) {
  const totalZones = stats?.totalZones ?? Number(row.total_zones ?? 0);
  const masteredZones = stats?.masteredZones ?? Number(row.mastered_zones ?? 0);
  return {
    id: row.id,
    title: row.title,
    fileType: row.file_type,
    fileUrl: row.file_url ?? null,
    extractedText: row.extracted_text ?? null,
    extractedTextConfidence: row.extracted_text_confidence ?? null,
    extractedTextWords: row.extracted_text_words ?? null,
    textReviewed: Boolean(row.text_reviewed),
    totalZones,
    masteredZones,
    progressPercentage: totalZones ? Math.round((masteredZones / totalZones) * 100) : 0,
    createdAt: row.created_at,
    nextReviewDue: stats?.nextReviewDue ?? null,
  };
}

/**
 * List-view shape: identical metadata, but never the extracted text or OCR
 * words (each up to megabytes). List endpoints must not ship note contents.
 */
export function islandSummaryFromRow(row: Record<string, unknown>, stats?: { totalZones?: number; masteredZones?: number; nextReviewDue?: string | null }) {
  return {
    ...islandFromRow(row, stats),
    extractedText: null,
    extractedTextWords: null,
  };
}

export function todayUtc() {
  return new Date().toISOString().slice(0, 10);
}

/** YYYY-MM-DD for an instant in the learner's IANA timezone. */
export function localDateString(date: Date, timeZone = "UTC") {
  try {
    return new Intl.DateTimeFormat("en-CA", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(date);
  } catch {
    return date.toISOString().slice(0, 10);
  }
}

export function addDays(date: Date, days: number) {
  const next = new Date(date);
  next.setUTCDate(next.getUTCDate() + days);
  return next.toISOString().slice(0, 10);
}

export async function getIslandStats(client: SupabaseClient, islandId: string) {
  const { data: zones, error } = await client
    .from("zones")
    .select("id,status,mastery_score")
    .eq("island_id", islandId);
  if (error) throw error;
  const rows = zones ?? [];
  const ids = rows.map((row) => row.id);
  const { data: schedules, error: scheduleError } = ids.length
    ? await client
      .from("review_schedule")
      .select("next_review_date")
      .in("zone_id", ids)
      .order("next_review_date", { ascending: true })
      .limit(1)
    : { data: [], error: null };
  if (scheduleError) throw scheduleError;
  return {
    totalZones: rows.length,
    masteredZones: rows.filter((row) => row.status === "mastered").length,
    nextReviewDue: schedules?.[0]?.next_review_date ?? null,
  };
}