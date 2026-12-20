import { jsonResponse, optionsResponse } from "../_shared/cors.ts";
import { ensureProfile, errorResponse, hasRefilledEnergyToday, jsonBody, profileFromRow, refillEnergyIfDue, requireAuth } from "../_shared/supabase.ts";

async function withHeatmap(client: Parameters<typeof ensureProfile>[0], userId: string, profileRow: Record<string, unknown>) {
  const timezone = String(profileRow.timezone ?? "UTC");
  const [heatmapResult, refilledToday] = await Promise.all([
    // Aggregated in SQL (migration 015): one row per study day instead of
    // every attempt in the last year.
    client.rpc("study_heatmap"),
    hasRefilledEnergyToday(client, userId, timezone),
  ]);
  if (heatmapResult.error) throw heatmapResult.error;
  return {
    ...profileFromRow(profileRow),
    energyRefillUsedToday: refilledToday,
    studyHeatmap: ((heatmapResult.data ?? []) as Array<Record<string, unknown>>).map((row) => ({
      date: String(row.day).slice(0, 10),
      value: Number(row.minutes ?? 0),
    })),
  };
}

function isValidTimeZone(value: string) {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: value }).format();
    return true;
  } catch {
    return false;
  }
}

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") return optionsResponse();
  try {
    const { client, user } = await requireAuth(request);
    if (request.method === "GET") {
      const profile = await ensureProfile(client, user);
      return jsonResponse(await withHeatmap(client, user.id, await refillEnergyIfDue(client, user.id, profile)));
    }
    if (request.method !== "PATCH") return errorResponse(new Error("Method not allowed"), 405);
    const body = await jsonBody(request);
    const update: Record<string, unknown> = {};

    if (body.dailyGoalMinutes !== undefined) {
      const dailyGoalMinutes = Number(body.dailyGoalMinutes);
      if (!Number.isInteger(dailyGoalMinutes) || dailyGoalMinutes < 5 || dailyGoalMinutes > 180) {
        throw new Error("dailyGoalMinutes must be between 5 and 180");
      }
      update.daily_goal_minutes = dailyGoalMinutes;
    }

    if (body.displayName !== undefined) {
      const displayName = String(body.displayName).replace(/\s+/g, " ").trim().slice(0, 40);
      if (displayName.length < 1) throw new Error("Tell us what to call you");
      update.display_name = displayName;
    }

    if (body.timezone !== undefined) {
      const timezone = String(body.timezone).trim();
      if (!timezone || !isValidTimeZone(timezone)) throw new Error("Choose a valid timezone");
      update.timezone = timezone;
    }

    if (body.reminderTime !== undefined) {
      const reminderTime = String(body.reminderTime).trim();
      if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(reminderTime)) throw new Error("reminderTime must look like 19:00");
      update.reminder_time = `${reminderTime}:00`;
    }

    if (body.notificationsEnabled !== undefined) {
      update.notifications_enabled = Boolean(body.notificationsEnabled);
    }

    if (body.onboarded !== undefined) {
      update.onboarded = Boolean(body.onboarded);
    }

    if (Object.keys(update).length === 0) throw new Error("Nothing to update");

    const { data, error } = await client
      .from("user_profiles")
      .update(update)
      .eq("user_id", user.id)
      .select("*")
      .single();
    if (error) throw error;
    return jsonResponse(await withHeatmap(client, user.id, data));
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    return errorResponse(
      error,
      message.includes("Authentication") ? 401 : 400,
    );
  }
});
