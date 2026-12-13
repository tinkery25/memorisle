import { jsonResponse, optionsResponse } from "../_shared/cors.ts";
import { ensureProfile, errorResponse, localDateString, profileFromRow, requireAuth } from "../_shared/supabase.ts";

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") return optionsResponse();
  try {
    const { client, user } = await requireAuth(request);
    const profile = profileFromRow(await ensureProfile(client, user));
    const today = localDateString(new Date(), profile.timezone ?? "UTC");
    const { data: schedules, error } = await client.from("review_schedule")
      .select("zone_id,next_review_date")
      .eq("user_id", user.id)
      .lte("next_review_date", today)
      .order("next_review_date", { ascending: true });
    if (error) throw error;
    const ids = (schedules ?? []).map((row) => row.zone_id);
    const { data: zones, error: zoneError } = ids.length
      ? await client.from("zones").select("id,island_id,title,mastery_score").in("id", ids)
      : { data: [], error: null };
    if (zoneError) throw zoneError;
    const islandIds = [...new Set((zones ?? []).map((zone) => zone.island_id))];
    const { data: islands, error: islandError } = islandIds.length
      ? await client.from("islands").select("id,title").in("id", islandIds)
      : { data: [], error: null };
    if (islandError) throw islandError;
    const titles = new Map((islands ?? []).map((island) => [island.id, island.title]));
    return jsonResponse((schedules ?? []).map((schedule) => {
      const zone = (zones ?? []).find((item) => item.id === schedule.zone_id);
      return zone ? {
        zoneId: zone.id,
        islandId: zone.island_id,
        islandTitle: titles.get(zone.island_id) ?? "Study island",
        zoneTitle: zone.title,
        nextReviewDate: schedule.next_review_date,
        masteryScore: Number(zone.mastery_score ?? 0),
      } : null;
    }).filter(Boolean));
  } catch (error) {
    return errorResponse(error, error instanceof Error && error.message.includes("Authentication") ? 401 : 500);
  }
});