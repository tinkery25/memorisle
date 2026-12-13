-- 006_display_name.sql
--
-- Ask every learner what to call them, and store it so the avatar can show
-- their initials instead of a placeholder. Safe to re-run.

ALTER TABLE public.user_profiles
  ADD COLUMN IF NOT EXISTS display_name TEXT;

ALTER TABLE public.user_profiles
  DROP CONSTRAINT IF EXISTS user_profiles_display_name_check;

ALTER TABLE public.user_profiles
  ADD CONSTRAINT user_profiles_display_name_check
  CHECK (
    display_name IS NULL
    OR char_length(btrim(display_name)) BETWEEN 1 AND 40
  );
