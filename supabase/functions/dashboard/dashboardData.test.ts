import assert from "node:assert/strict";
import test from "node:test";
import { dueReviewRows, islandStatsMap } from "../_shared/learning.ts";

test("islandStatsMap folds zone rows into one entry per island", () => {
  const stats = islandStatsMap(
    [
      { id: "a1", island_id: "one", status: "mastered" },
      { id: "a2", island_id: "one", status: "available" },
      { id: "b1", island_id: "two", status: "locked" },
    ],
    [
      { zone_id: "a1", next_review_date: "2026-12-20" },
      { zone_id: "a2", next_review_date: "2026-12-17" },
    ],
  );

  assert.deepEqual(stats.get("one"), {
    totalZones: 2,
    masteredZones: 1,
    nextReviewDue: "2026-12-17",
  });
  assert.deepEqual(stats.get("two"), {
    totalZones: 1,
    masteredZones: 0,
    nextReviewDue: null,
  });
  assert.equal(stats.size, 2);
});

test("islandStatsMap handles an island with no zones", () => {
  assert.equal(islandStatsMap([], []).get("empty"), undefined);
});

test("dueReviewRows pairs each due schedule with its zone and island", () => {
  const rows = dueReviewRows(
    [
      { zone_id: "a2", next_review_date: "2026-12-16" },
      { zone_id: "b1", next_review_date: "2026-12-18" },
      { zone_id: "gone", next_review_date: "2026-12-19" },
    ],
    [
      { id: "a2", island_id: "one", title: "Transport", mastery_score: 72 },
      { id: "b1", island_id: "unknown-island", title: "Osmosis", mastery_score: null },
    ],
    [{ id: "one", title: "Cell Membrane" }],
  );

  assert.deepEqual(rows, [
    {
      zoneId: "a2",
      islandId: "one",
      islandTitle: "Cell Membrane",
      zoneTitle: "Transport",
      nextReviewDate: "2026-12-16",
      masteryScore: 72,
    },
    {
      zoneId: "b1",
      islandId: "unknown-island",
      islandTitle: "Study island",
      zoneTitle: "Osmosis",
      nextReviewDate: "2026-12-18",
      masteryScore: 0,
    },
  ]);
});
