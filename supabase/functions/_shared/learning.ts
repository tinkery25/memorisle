/**
 * Pure aggregations shared by the dashboard, islands and island-detail
 * functions. The functions fetch the rows in bulk and let these helpers fold
 * them into the per-island stats and due-review list, instead of issuing two
 * queries per island from the edge.
 */

export type ZoneSummaryRow = {
  id: string;
  island_id: string;
  title?: string | null;
  status?: string | null;
  mastery_score?: number | string | null;
};

export type ScheduleSummaryRow = {
  zone_id: string;
  next_review_date: string;
};

export type IslandStats = {
  totalZones: number;
  masteredZones: number;
  nextReviewDue: string | null;
};

/** Per-island zone totals, mastery and earliest review date. */
export function islandStatsMap(
  zones: ZoneSummaryRow[],
  schedules: ScheduleSummaryRow[],
): Map<string, IslandStats> {
  const nextDueByZone = new Map<string, string>();
  for (const schedule of schedules) {
    const current = nextDueByZone.get(schedule.zone_id);
    if (!current || schedule.next_review_date < current) {
      nextDueByZone.set(schedule.zone_id, schedule.next_review_date);
    }
  }

  const stats = new Map<string, IslandStats>();
  for (const zone of zones) {
    const entry = stats.get(zone.island_id) ?? {
      totalZones: 0,
      masteredZones: 0,
      nextReviewDue: null,
    };
    entry.totalZones += 1;
    if (zone.status === "mastered") entry.masteredZones += 1;
    const due = nextDueByZone.get(zone.id);
    if (due && (!entry.nextReviewDue || due < entry.nextReviewDue)) {
      entry.nextReviewDue = due;
    }
    stats.set(zone.island_id, entry);
  }
  return stats;
}

/** Due review rows in the order the schedule query returned them. */
export function dueReviewRows(
  dueSchedules: ScheduleSummaryRow[],
  zones: ZoneSummaryRow[],
  islands: { id: string; title: string | null }[],
) {
  const zoneById = new Map(zones.map((zone) => [zone.id, zone]));
  const islandTitles = new Map(islands.map((island) => [island.id, island.title]));
  const rows: {
    zoneId: string;
    islandId: string;
    islandTitle: string;
    zoneTitle: string;
    nextReviewDate: string;
    masteryScore: number;
  }[] = [];

  for (const schedule of dueSchedules) {
    const zone = zoneById.get(schedule.zone_id);
    if (!zone) continue;
    rows.push({
      zoneId: zone.id,
      islandId: zone.island_id,
      islandTitle: islandTitles.get(zone.island_id) ?? "Study island",
      zoneTitle: zone.title ?? "Study zone",
      nextReviewDate: schedule.next_review_date,
      masteryScore: Number(zone.mastery_score ?? 0),
    });
  }
  return rows;
}
