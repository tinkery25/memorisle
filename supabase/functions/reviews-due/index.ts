import { jsonResponse, optionsResponse } from "../_shared/cors.ts";
import { ensureProfile, errorResponse, localDateString, profileFromRow, requireAuth } from "../_shared/supabase.ts";

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") return optionsResponse();
  try {
    const { client, user } = await requireAuth(request);
    const profile = profileFromRow(await ensureProfile(client, user));
    const today = localDateString(new Date(), profile.timezone ?? "UTC");

    // One embedded read (schedule -> zone -> island) instead of three
    // round trips; RLS still restricts every table to the signed-in learner.
    const { data, error } = await client.from("review_schedule")
      .select("zone_id,next_review_date,zones!inner(id,island_id,title,mastery_score,islands!inner(id,title))")
      .eq("user_id", user.id)
      .lte("next_review_date", today)
      .order("next_review_date", { ascending: true });
    if (error) throw error;

    const asRecord = (value: unknown): Record<string, unknown> | null => {
      const item = Array.isArray(value) ? value[0] : value;
      return item && typeof item === "object" ? item as Record<string, unknown> : null;
    };

    return jsonResponse((data ?? []).flatMap((row) => {
      const zone = asRecord(row.zones);
      if (!zone) return [];
      const island = asRecord(zone.islands);
      return [{
        zoneId: String(zone.id ?? row.zone_id),
        islandId: String(zone.island_id ?? island?.id ?? ""),
        islandTitle: String(island?.title ?? "Study island"),
        zoneTitle: String(zone.title ?? "Study zone"),
        nextReviewDate: row.next_review_date,
        masteryScore: Number(zone.mastery_score ?? 0),
      }];
    }));
  } catch (error) {
    return errorResponse(error, error instanceof Error && error.message.includes("Authentication") ? 401 : 500);
  }
});
