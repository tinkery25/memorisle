-- 013_fix_auth_trigger_email_reuse.sql
--
-- A returning email could fail to sign up with a 500 from Supabase Auth:
--   duplicate key value violates unique constraint "users_email_key"
--
-- Why: deleting an account straight from the Auth dashboard (instead of
-- through the app's delete-account function) removes auth.users but leaves the
-- row in public.users. When the same email later asks for a first sign-in
-- code, Supabase inserts a fresh auth.users row, the auth trigger tries to
-- insert a public.users row with the same email and a new id, and the UNIQUE
-- email constraint rejects it before any code can be sent.
--
-- This replaces the trigger function so it first clears a stale public.users
-- row for that email when the old id no longer exists in auth.users (its
-- profile, islands, zones, reviews, quests and attempts cascade away with it),
-- then creates the new user and profile as before. The existing trigger keeps
-- pointing at this function by OID, so no ALTER/CREATE TRIGGER is needed.
--
-- Safe to run more than once.

CREATE OR REPLACE FUNCTION public.handle_new_memorisle_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  -- Clear an orphaned identity row left by an account deleted outside the
  -- app, so the same email can start a fresh account.
  DELETE FROM public.users AS stale
  WHERE lower(stale.email) = lower(NEW.email)
    AND stale.id <> NEW.id
    AND NOT EXISTS (
      SELECT 1
      FROM auth.users AS a
      WHERE a.id = stale.id
    );

  INSERT INTO public.users (id, email, full_name)
  VALUES (
    NEW.id,
    NEW.email,
    COALESCE(NEW.raw_user_meta_data->>'full_name', NEW.raw_user_meta_data->>'name')
  )
  ON CONFLICT (id) DO UPDATE SET email = EXCLUDED.email;

  INSERT INTO public.user_profiles (user_id)
  VALUES (NEW.id)
  ON CONFLICT (user_id) DO NOTHING;

  RETURN NEW;
END;
$$;
