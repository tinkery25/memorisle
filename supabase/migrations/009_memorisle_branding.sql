-- 009_memorisle_branding.sql
--
-- The app is now Memorisle. Historical migrations keep their original text so
-- they stay reproducible, but an installed database still holds two internal
-- identifiers from the old name:
--
--   * public.handle_new_quizforge_user() and its auth trigger
--   * public.quizforge_local_date() and every function body that calls it
--
-- This migration renames them in place. Renaming the date helper is not enough
-- on its own: PL/pgSQL resolves function names when a body runs, so every body
-- that mentions the old name is redefined with the new one. `pg_get_functiondef`
-- preserves SECURITY DEFINER, SET search_path and the rest of each definition,
-- and CREATE OR REPLACE keeps the existing grants.
--
-- Safe to run more than once.

-- ---------------------------------------------------------------------------
-- Auth trigger: profile bootstrap function
-- ---------------------------------------------------------------------------

DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
      AND p.proname = 'handle_new_quizforge_user'
  ) THEN
    ALTER FUNCTION public.handle_new_quizforge_user() RENAME TO handle_new_memorisle_user;
  END IF;
END $$;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM pg_trigger t
    JOIN pg_class c ON c.oid = t.tgrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'auth'
      AND c.relname = 'users'
      AND t.tgname = 'on_auth_user_created_quizforge'
  ) THEN
    ALTER TRIGGER on_auth_user_created_quizforge ON auth.users
      RENAME TO on_auth_user_created_memorisle;
  END IF;
END $$;

-- ---------------------------------------------------------------------------
-- Local-date helper
-- ---------------------------------------------------------------------------

DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
      AND p.proname = 'quizforge_local_date'
  ) THEN
    ALTER FUNCTION public.quizforge_local_date(TEXT, TIMESTAMPTZ)
      RENAME TO memorisle_local_date;
  END IF;
END $$;

-- Redefine every remaining body that calls the old name. Definitions are
-- collected first so no function is rewritten while the catalog is scanned.
DO $$
DECLARE
  v_defs TEXT[];
  v_def TEXT;
BEGIN
  SELECT array_agg(pg_get_functiondef(p.oid))
  INTO v_defs
  FROM pg_proc p
  JOIN pg_namespace n ON n.oid = p.pronamespace
  WHERE n.nspname = 'public'
    AND p.prosrc LIKE '%quizforge_local_date%';

  IF v_defs IS NOT NULL THEN
    FOREACH v_def IN ARRAY v_defs LOOP
      EXECUTE replace(v_def, 'quizforge_local_date', 'memorisle_local_date');
    END LOOP;
  END IF;
END $$;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
      AND p.proname = 'memorisle_local_date'
  ) THEN
    REVOKE ALL ON FUNCTION public.memorisle_local_date(TEXT, TIMESTAMPTZ) FROM PUBLIC, anon;
    GRANT EXECUTE ON FUNCTION public.memorisle_local_date(TEXT, TIMESTAMPTZ) TO authenticated;
  END IF;
END $$;

NOTIFY pgrst, 'reload schema';
