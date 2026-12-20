import { optionsResponse, corsHeaders } from "../_shared/cors.ts";
import { dueReviewRows, islandStatsMap } from "../_shared/learning.ts";
import {
  errorResponse,
  ensureProfile,
  hasRefilledEnergyToday,
  islandSummaryFromRow,
  localDateString,
  profileFromRow,
  refillEnergyIfDue,
  requireAuth,
} from "../_shared/supabase.ts";

const QUEST_COPY: Record<string, { title: string; description: string }> = {
  complete_zone: { title: "Finish one quiz", description: "Complete any zone quiz today." },
  high_score: { title: "Score 80% or higher", description: "Show that the idea really landed." },
  review_zone: { title: "Clear a review", description: "Practise a zone you have already tried." },
};

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") return optionsResponse();
  try {
    const { client, user } = await requireAuth(request);
    const stored = await ensureProfile(client, user);
    const timezone = String(stored.timezone ?? "UTC");
    const today = localDateString(new Date(), timezone);

    const weekStart = new Date(`${today}T00:00:00Z`);
    const weekDates = Array.from({ length: 7 }, (_, index) => {
      const date = new Date(weekStart);
      date.setUTCDate(date.getUTCDate() - (6 - index));
      return date.toISOString().slice(0, 10);
    });

    // Every read that only needs the user id goes out together. The old shape
    // ran them one after another and then asked twice per island for its
    // zones and review dates, which made this the hottest path in the app.
    const [profileRow, refilledToday, questsResult, studyResult, islandsResult, dueResult, attemptsResult] =
      await Promise.all([
        refillEnergyIfDue(client, user.id, stored),
        hasRefilledEnergyToday(client, user.id, timezone),
        client.rpc("ensure_daily_quests", { p_timezone: timezone }),
        client.from("study_days").select("day,source").eq("user_id", user.id).gte("day", weekDates[0]),
        client
          .from("islands")
          .select("id,title,file_type,file_url,extracted_text_confidence,text_reviewed,total_zones,mastered_zones,progress_percentage,created_at")
          .eq("user_id", user.id)
          .order("created_at", { ascending: false }),
        client
          .from("review_schedule")
          .select("zone_id,next_review_date")
          .eq("user_id", user.id)
          .lte("next_review_date", today)
          .order("next_review_date", { ascending: true }),
        client
          .from("quiz_attempts")
          .select("id,score,total_questions,xp_earned,completed_at")
          .eq("user_id", user.id)
          .order("completed_at", { ascending: false })
          .limit(5),
      ]);
    if (questsResult.error) throw questsResult.error;
    if (studyResult.error) throw studyResult.error;
    if (islandsResult.error) throw islandsResult.error;
    if (dueResult.error) throw dueResult.error;
    if (attemptsResult.error) throw attemptsResult.error;

    const islandRows = islandsResult.data ?? [];
    const islandIds = islandRows.map((row) => String(row.id));
    const zonesResult = islandIds.length
      ? await client
        .from("zones")
        .select("id,island_id,title,status,mastery_score")
        .in("island_id", islandIds)
      : { data: [], error: null };
    if (zonesResult.error) throw zonesResult.error;
    const zoneRows = zonesResult.data ?? [];
    const zoneIds = zoneRows.map((row) => String(row.id));
    const schedulesResult = zoneIds.length
      ? await client
        .from("review_schedule")
        .select("zone_id,next_review_date")
        .in("zone_id", zoneIds)
      : { data: [], error: null };
    if (schedulesResult.error) throw schedulesResult.error;

    const statsByIsland = islandStatsMap(zoneRows, schedulesResult.data ?? []);
    const islands = islandRows.map((row) => islandSummaryFromRow(row, statsByIsland.get(String(row.id))));
    const dueReviews = dueReviewRows(dueResult.data ?? [], zoneRows, islandRows);

    const profile = {
      ...profileFromRow(profileRow),
      energyRefillUsedToday: refilledToday,
    };

    const questRows = (questsResult.data ?? []) as Record<string, unknown>[];
    const dailyQuests = questRows.map((row) => {
      const copy = QUEST_COPY[String(row.quest_key)] ?? {
        title: String(row.quest_key),
        description: "Keep your daily loop moving.",
      };
      return {
        id: row.id,
        key: row.quest_key,
        title: copy.title,
        description: copy.description,
        target: Number(row.target ?? 1),
        progress: Number(row.progress ?? 0),
        rewardGems: Number(row.reward_gems ?? 0),
        claimed: Boolean(row.claimed_at),
      };
    });

    const studyMap = new Map((studyResult.data ?? []).map((row) => [String(row.day), String(row.source)]));
    const streakWeek = weekDates.map((date) => ({
      date,
      studied: studyMap.has(date),
      frozen: studyMap.get(date) === "freeze",
      today: date === today,
    }));

    return new Response(JSON.stringify({
      profile,
      dailyQuests,
      streakWeek,
      islands,
      dueReviews,
      recentActivity: (attemptsResult.data ?? []).map((attempt) => ({
        id: attempt.id,
        label: `Completed a quiz ${attempt.score}/${attempt.total_questions}`,
        detail: `+${attempt.xp_earned} XP`,
        createdAt: attempt.completed_at,
      })),
      studyGoalProgress: profile.dailyGoalMinutes
        ? Math.min(100, Math.round((profile.todayStudySeconds / 60 / profile.dailyGoalMinutes) * 100))
        : 0,
    }), { headers: { ...corsHeaders, "Content-Type": "application/json" } });
  } catch (error) {
    return errorResponse(error, error instanceof Error && error.message.includes("Authentication") ? 401 : 500);
  }
});
