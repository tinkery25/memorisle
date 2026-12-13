-- 003_grants.sql
--
-- PostgREST runs browser and Edge Function queries as the `authenticated` role.
-- RLS decides *which rows* a role may see; GRANT decides whether the role may
-- touch the table at all. Newer Supabase projects do not always add these
-- grants to tables created by a migration, which makes every query fail with
-- `permission denied for table …` even though the RLS policies are correct.
--
-- Safe to run more than once.

GRANT USAGE ON SCHEMA public TO authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO authenticated;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO authenticated;

-- Tables and functions added by future migrations.
ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO authenticated;
ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT EXECUTE ON FUNCTIONS TO authenticated;

-- Server-side tooling only; `service_role` already bypasses RLS.
GRANT ALL ON ALL TABLES IN SCHEMA public TO service_role;
GRANT ALL ON ALL FUNCTIONS IN SCHEMA public TO service_role;
