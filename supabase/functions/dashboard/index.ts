import { optionsResponse, corsHeaders } from "../_shared/cors.ts";
import {
  errorResponse,
  ensureProfile,
  getIslandStats,
  hasRefilledEnergyToday,
  islandFromRow,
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
    const profileRow = await refillEnergyIfDue(client, user.id, stored);
    const profile = {
      ...profileFromRow(profileRow),
      energyRefillUsedToday: await hasRefilledEnergyToday(client, user.id, String(profileRow.timezone ?? "UTC")),
    };
    const timezone = profile.timezone ?? "UTC";
    const today = localDateString(new Date(), timezone);

    const { data: questRows, error: questError } = await client.rpc("ensure_daily_quests", {
      p_timezone: timezone,
    });
    if (questError) throw questError;
    const dailyQuests = (questRows ?? []).map((row) => {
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

    const weekStart = new Date(`${today}T00:00:00Z`);
    const weekDates = Array.from({ length: 7 }, (_, index) => {
      const date = new Date(weekStart);
      date.setUTCDate(date.getUTCDate() - (6 - index));
      return date.toISOString().slice(0, 10);
    });
    const { data: studyRows, error: studyError } = await client
      .from("study_days")
      .select("day,source")
      .eq("user_id", user.id)
      .gte("day", weekDates[0]);
    if (studyError) throw studyError;
    const studyMap = new Map((studyRows ?? []).map((row) => [String(row.day), String(row.source)]));
    const streakWeek = weekDates.map((date) => ({
      date,
      studied: studyMap.has(date),
      frozen: studyMap.get(date) === "freeze",
      today: date === today,
    }));

    const { data: islandRows, error: islandError } = await client
      .from("islands")
      .select("*")
      .eq("user_id", user.id)
      .order("created_at", { ascending: false });
    if (islandError) throw islandError;

    const islands = await Promise.all((islandRows ?? []).map(async (row) =>
      islandFromRow(row, await getIslandStats(client, String(row.id)))));
    const { data: dueRows, error: dueError } = await client
      .from("review_schedule")
      .select("zone_id,next_review_date")
      .eq("user_id", user.id)
      .lte("next_review_date", today)
      .order("next_review_date", { ascending: true });
    if (dueError) throw dueError;
    const dueIds = (dueRows ?? []).map((row) => row.zone_id);
    const { data: zones, error: zoneError } = dueIds.length
      ? await client.from("zones").select("id,island_id,title,mastery_score").in("id", dueIds)
      : { data: [], error: null };
    if (zoneError) throw zoneError;
    const islandIds = [...new Set((zones ?? []).map((row) => row.island_id))];
    const { data: dueIslands, error: dueIslandError } = islandIds.length
      ? await client.from("islands").select("id,title").in("id", islandIds)
      : { data: [], error: null };
    if (dueIslandError) throw dueIslandError;
    const islandTitles = new Map((dueIslands ?? []).map((row) => [row.id, row.title]));
    const dueReviews = (dueRows ?? []).map((review) => {
      const zone = (zones ?? []).find((row) => row.id === review.zone_id);
      return zone ? {
        zoneId: zone.id,
        islandId: zone.island_id,
        islandTitle: islandTitles.get(zone.island_id) ?? "Study island",
        zoneTitle: zone.title,
        nextReviewDate: review.next_review_date,
        masteryScore: Number(zone.mastery_score ?? 0),
      } : null;
    }).filter(Boolean);

    const { data: attempts, error: attemptError } = await client
      .from("quiz_attempts")
      .select("id,score,total_questions,xp_earned,completed_at")
      .eq("user_id", user.id)
      .order("completed_at", { ascending: false })
      .limit(5);
    if (attemptError) throw attemptError;

    return new Response(JSON.stringify({
      profile,
      dailyQuests,
      streakWeek,
      islands,
      dueReviews,
      recentActivity: (attempts ?? []).map((attempt) => ({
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
