-- 004_delete_account.sql
--
-- Self-service account deletion. The browser cannot delete an `auth.users`
-- row, so this function runs as its owner (SECURITY DEFINER) and only ever
-- removes the caller's own data. `public.users` cascades to profiles, islands,
-- zones, quizzes, attempts, reviews and gem transactions.
--
-- Safe to run more than once.

CREATE OR REPLACE FUNCTION public.delete_account()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  caller uuid := auth.uid();
BEGIN
  IF caller IS NULL THEN
    RAISE EXCEPTION 'not authenticated' USING ERRCODE = '42501';
  END IF;

  -- Uploaded study documents are removed by the browser through the Storage
  -- API before this call: Supabase blocks direct DELETEs on storage.objects.

  DELETE FROM public.users WHERE id = caller;
  DELETE FROM auth.users WHERE id = caller;
END;
$$;

REVOKE ALL ON FUNCTION public.delete_account() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.delete_account() FROM anon;
GRANT EXECUTE ON FUNCTION public.delete_account() TO authenticated;
