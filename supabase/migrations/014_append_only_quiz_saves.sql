-- 014_append_only_quiz_saves.sql
--
-- A quiz row is referenced by the browser that is currently taking it and by
-- public.quiz_attempts (ON DELETE CASCADE). save_generated_quiz used to delete
-- every existing quiz for the zone before inserting the new one. If two
-- first-time generations ran at the same time (for example a duplicate page
-- mount or two open tabs), the second call deleted the row the first caller
-- had just received, so finishing that quiz failed with "Quiz was not found".
--
-- Quiz rows are now append-only: every generation returns its own stored id,
-- older quiz ids stay valid for tabs already taking them, and quiz_attempts
-- history is never cascaded away. get_zone_quiz already returns the newest
-- valid quiz for the zone.
--
-- Safe to run more than once.

create or replace function public.save_generated_quiz(
  p_user_id uuid,
  p_zone_id uuid,
  p_questions jsonb
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_quiz_id uuid;
begin
  if p_user_id is null or p_zone_id is null then
    raise exception 'Quiz and zone are required';
  end if;

  if not exists (
    select 1
    from public.zones z
    join public.islands i on i.id = z.island_id
    where z.id = p_zone_id and i.user_id = p_user_id
  ) then
    raise exception 'Study zone was not found';
  end if;

  if exists (
    select 1 from public.zones
    where id = p_zone_id and status = 'locked'
  ) then
    raise exception 'This zone is still locked';
  end if;

  if jsonb_typeof(p_questions) <> 'array' or jsonb_array_length(p_questions) <> 10 then
    raise exception 'A quiz must contain exactly 10 questions';
  end if;

  insert into public.quizzes (zone_id, user_id, questions)
  values (p_zone_id, p_user_id, p_questions)
  returning id into v_quiz_id;

  return v_quiz_id;
end;
$$;

revoke all on function public.save_generated_quiz(uuid, uuid, jsonb)
  from public, anon, authenticated;
grant execute on function public.save_generated_quiz(uuid, uuid, jsonb)
  to service_role;

notify pgrst, 'reload schema';
