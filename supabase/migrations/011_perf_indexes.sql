-- 011_perf_indexes.sql
--
-- Indexes for the bulk reads the dashboard, islands, island-detail and
-- reviews-due functions use. Before this, those functions looked up review
-- dates one zone at a time (filtering by zone_id), which the unique
-- (user_id, zone_id) index cannot serve. Safe to re-run.

CREATE INDEX IF NOT EXISTS review_schedule_zone_id_idx
  ON public.review_schedule (zone_id);

CREATE INDEX IF NOT EXISTS islands_user_created_idx
  ON public.islands (user_id, created_at DESC);
