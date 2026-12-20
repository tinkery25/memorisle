import { jsonResponse, optionsResponse } from "../_shared/cors.ts";
import { ensureProfile, errorResponse, getIslandStats, islandFromRow, jsonBody, localDateString, requireAuth, sanitizeWords, zoneFromRow } from "../_shared/supabase.ts";

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") return optionsResponse();
  try {
    const { client, user } = await requireAuth(request);
    const body = await jsonBody(request, 6_000_000);
    const islandId = String(body.islandId ?? "");
    if (!islandId) return errorResponse(new Error("islandId is required"));
    if (request.method === "PATCH") {
      const updates: Record<string, unknown> = {};
      if (typeof body.title === "string") updates.title = body.title.trim().slice(0, 200);
      if (typeof body.extractedText === "string") {
        updates.extracted_text = body.extractedText.slice(0, 2_000_000);
      }
      if (typeof body.textReviewed === "boolean") updates.text_reviewed = body.textReviewed;
      if (Array.isArray(body.extractedTextWords)) {
        updates.extracted_text_words = sanitizeWords(body.extractedTextWords);
      }
      if (Object.keys(updates).length === 0) throw new Error("Nothing to update");

      const { data, error } = await client.from("islands").update(updates).eq("id", islandId).eq("user_id", user.id).select("*").single();
      if (error) throw error;
      return jsonResponse(islandFromRow(data, await getIslandStats(client, islandId)));
    }
    // The island, its zones and the profile timezone do not depend on each
    // other; fetch them together, then one schedule lookup for the whole island.
    const [islandResult, zonesResult, profile] = await Promise.all([
      client.from("islands").select("*").eq("id", islandId).eq("user_id", user.id).single(),
      client.from("zones").select("*").eq("island_id", islandId).order("zone_order"),
      ensureProfile(client, user),
    ]);
    if (islandResult.error) throw islandResult.error;
    if (zonesResult.error) throw zonesResult.error;
    const zones = zonesResult.data ?? [];
    const today = localDateString(new Date(), String(profile.timezone ?? "UTC"));
    const zoneIds = zones.map((zone) => zone.id);
    const { data: schedules, error: scheduleError } = zoneIds.length
      ? await client.from("review_schedule").select("zone_id,next_review_date").in("zone_id", zoneIds)
      : { data: [], error: null };
    if (scheduleError) throw scheduleError;
    const dueByZone = new Map<string, boolean>(
      (schedules ?? []).map((row) => [String(row.zone_id), String(row.next_review_date) <= today] as const),
    );
    const nextReviewDue = (schedules ?? []).reduce<string | null>((earliest, row) => {
      const date = String(row.next_review_date);
      return earliest === null || date < earliest ? date : earliest;
    }, null);
    const stats = {
      totalZones: zones.length,
      masteredZones: zones.filter((zone) => zone.status === "mastered").length,
      nextReviewDue,
    };
    return jsonResponse({
      ...islandFromRow(islandResult.data, stats),
      zones: zones.map((zone) => zoneFromRow({ ...zone, review_due: dueByZone.get(String(zone.id)) ?? false })),
    });
  } catch (error) {
    return errorResponse(error, error instanceof Error && error.message.includes("Authentication") ? 401 : 500);
  }
});
