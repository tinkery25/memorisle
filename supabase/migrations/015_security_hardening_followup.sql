-- 015_security_hardening_followup.sql
--
-- Pre-launch audit follow-ups:
--   * Repeat/review quiz attempts no longer award XP or gems and no longer
--     credit study time (farming fix); credited seconds are capped at 600.
--   * study_heatmap() aggregates a year of attempts in SQL (one row per day)
--     instead of shipping every attempt row to the profile function.
--   * Index + one-time cleanup for append-only quizzes (migration 014):
--     keep the newest quiz per (zone, user) and anything referenced by an
--     attempt; delete the rest.
--   * DB-level validation mirrors the profile function: daily goal range,
--     valid IANA timezone (trigger), extracted_text length cap.
--   * Revoke EXECUTE on trigger-internal functions and TRUNCATE from
--     authenticated (least privilege; PostgREST never needs either).
--
-- Safe to run more than once.

begin;

create or replace function public.submit_quiz_attempt(
  p_quiz_id uuid,
  p_zone_id uuid,
  p_answers jsonb,
  p_time_spent_seconds integer default 0
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_quiz public.quizzes%rowtype;
  v_zone public.zones%rowtype;
  v_profile public.user_profiles%rowtype;
  v_index integer;
  v_answer jsonb;
  v_selected text;
  v_correct_option integer;
  v_score integer := 0;
  v_total_questions integer := 10;
  v_timezone text;
  v_today date;
  v_yesterday date;
  v_current_streak integer;
  v_previous_streak integer;
  v_previous_level integer;
  v_next_level integer;
  v_last_study_date date;
  v_energy integer;
  v_energy_earned integer;
  v_energy_used integer := 0;
  v_energy_last_refill timestamptz;
  v_xp_earned integer;
  v_gems_earned integer;
  v_next_xp integer;
  v_percentage integer;
  v_zone_status text;
  v_next_zone_unlocked boolean := false;
  v_review_days integer;
  v_attempt_id uuid;
  v_total_zones integer;
  v_mastered_zones integer;
  v_existing_repetitions integer;
  v_is_review boolean := false;
  v_credited_seconds integer := 0;
  v_freeze_used boolean := false;
  v_freezes integer;
  v_review jsonb := '[]'::jsonb;
begin
  if v_user_id is null then
    raise exception 'Authentication is required';
  end if;

  if p_quiz_id is null or p_zone_id is null then
    raise exception 'Quiz and zone are required';
  end if;

  if p_time_spent_seconds < 0 then
    raise exception 'Time spent cannot be negative';
  end if;

  -- Direct RPC callers can bypass the edge function's clamp.
  p_time_spent_seconds := least(greatest(p_time_spent_seconds, 0), 600);

  if p_answers is null
     or jsonb_typeof(p_answers) <> 'array'
     or jsonb_array_length(p_answers) <> v_total_questions then
    raise exception 'A complete 10-question answer set is required';
  end if;

  select q.*
  into v_quiz
  from public.quizzes as q
  where q.id = p_quiz_id
    and q.zone_id = p_zone_id
    and q.user_id = v_user_id
  for update;

  if not found then
    raise exception 'Quiz was not found';
  end if;

  if jsonb_typeof(v_quiz.questions) <> 'array'
     or jsonb_array_length(v_quiz.questions) <> v_total_questions then
    raise exception 'Stored quiz must contain exactly 10 questions';
  end if;

  for v_index in 0..(v_total_questions - 1) loop
    v_answer := p_answers -> v_index;

    if jsonb_typeof(v_answer) <> 'object'
       or (v_answer ? 'questionIndex') is false
       or (v_answer ? 'selectedOption') is false
       or (v_answer->>'questionIndex')::integer <> v_index
       or nullif(v_answer->>'selectedOption', '') is null then
      raise exception 'Answers must be submitted in question order';
    end if;

    v_selected := v_answer->>'selectedOption';
    v_correct_option := (v_quiz.questions -> v_index ->> 'correctOption')::integer;

    if v_correct_option is null
       or v_correct_option < 0
       or v_correct_option > 3
       or jsonb_typeof(v_quiz.questions -> v_index -> 'options') <> 'array'
       or v_correct_option >= jsonb_array_length(v_quiz.questions -> v_index -> 'options') then
      raise exception 'Stored quiz question % is malformed', v_index + 1;
    end if;

    if v_selected = (v_quiz.questions -> v_index -> 'options' ->> v_correct_option) then
      v_score := v_score + 1;
    end if;

    v_review := v_review || jsonb_build_array(jsonb_build_object(
      'questionIndex', v_index,
      'correctText', v_quiz.questions -> v_index -> 'options' ->> v_correct_option,
      'explanation', v_quiz.questions -> v_index ->> 'explanation',
      'isCorrect', v_selected = (v_quiz.questions -> v_index -> 'options' ->> v_correct_option)
    ));
  end loop;

  select z.*
  into v_zone
  from public.zones as z
  join public.islands as i on i.id = z.island_id
  where z.id = p_zone_id
    and i.user_id = v_user_id
  for update of z;

  if not found then
    raise exception 'Study zone was not found';
  end if;

  if v_zone.status not in ('available', 'in_progress', 'review_due', 'mastered') then
    raise exception 'This zone is still locked';
  end if;

  select p.*
  into v_profile
  from public.user_profiles as p
  where p.user_id = v_user_id
  for update;

  if not found then
    raise exception 'Study profile was not found';
  end if;

  v_timezone := coalesce(nullif(v_profile.timezone, ''), 'UTC');
  v_today := public.memorisle_local_date(v_timezone);
  v_yesterday := v_today - 1;

  -- A second (or later) attempt on a zone is practice/review: it does not cost
  -- energy, because reviews are the habit the schedule is trying to build.
  v_is_review := coalesce(v_zone.mastery_score, 0) > 0
    or exists (
      select 1 from public.quiz_attempts as previous
      where previous.user_id = v_user_id
        and previous.zone_id = p_zone_id
    );
  v_credited_seconds := case when v_is_review then 0 else p_time_spent_seconds end;

  v_energy := coalesce(v_profile.energy, 0);
  v_energy_last_refill := coalesce(v_profile.energy_last_refill, now());
  v_energy_earned := floor(extract(epoch from (now() - v_energy_last_refill)) / (6 * 60 * 60))::integer;

  if v_energy_earned > 0 then
    v_energy := least(5, v_energy + v_energy_earned);
    v_energy_last_refill := case
      when v_energy >= 5 then now()
      else v_energy_last_refill + make_interval(hours => v_energy_earned * 6)
    end;
  end if;

  if not v_is_review then
    if v_energy < 1 then
      raise exception 'You are out of energy. Refill before starting another quiz.';
    end if;
    v_energy := v_energy - 1;
    v_energy_used := 1;
  end if;

  -- Every first attempt costs one energy point, even a perfect score.
  -- Only reviews and repeat practice are free.

  v_previous_streak := coalesce(v_profile.current_streak, 0);
  v_last_study_date := v_profile.last_study_date;

  -- Auto-spend one freeze for exactly one missed day. A longer gap is a real
  -- break; freezes should not silently erase a week away.
  if v_last_study_date = v_yesterday - 1
     and coalesce(v_profile.streak_freezes_available, 0) > 0 then
    v_freezes := v_profile.streak_freezes_available - 1;
    v_last_study_date := v_yesterday;
    v_freeze_used := true;
    insert into public.study_days (user_id, day, source)
    values (v_user_id, v_yesterday, 'freeze')
    on conflict (user_id, day) do nothing;
  end if;

  v_current_streak := case
    when v_last_study_date = v_today then v_previous_streak
    when v_last_study_date = v_yesterday then v_previous_streak + 1
    else 1
  end;

  v_percentage := round((v_score::numeric / v_total_questions) * 100);
  v_xp_earned := case when v_is_review then 0 else v_score * 10 + case when v_score = v_total_questions then 25 else 0 end end;
  v_gems_earned := case when v_is_review then 0 when v_score = v_total_questions then 5 else 1 end end;
  v_previous_level := coalesce(v_profile.level, 1);
  v_next_xp := coalesce(v_profile.xp, 0) + v_xp_earned;
  v_next_level := floor(v_next_xp / 100) + 1;

  update public.user_profiles
  set xp = v_next_xp,
      level = v_next_level,
      current_streak = v_current_streak,
      longest_streak = greatest(coalesce(v_profile.longest_streak, 0), v_current_streak),
      last_study_date = v_today,
      energy = v_energy,
      energy_last_refill = v_energy_last_refill,
      gems = coalesce(v_profile.gems, 0) + v_gems_earned,
      streak_freezes_available = case
        when v_freeze_used then v_freezes
        else v_profile.streak_freezes_available
      end,
      today_study_seconds = case
        when v_profile.last_study_date = v_today
          then coalesce(v_profile.today_study_seconds, 0) + v_credited_seconds
        else v_credited_seconds
      end
  where user_id = v_user_id;

  insert into public.quiz_attempts (
    quiz_id, user_id, zone_id, score, total_questions, energy_used,
    gems_earned, xp_earned, duration_seconds
  )
  values (
    p_quiz_id, v_user_id, p_zone_id, v_score, v_total_questions, v_energy_used,
    v_gems_earned, v_xp_earned, p_time_spent_seconds
  )
  returning id into v_attempt_id;

  insert into public.gem_transactions (user_id, amount, reason)
  values (
    v_user_id,
    v_gems_earned,
    case when v_score = v_total_questions then 'perfect_score' else 'quiz_complete' end
  );

  insert into public.study_days (user_id, day, source)
  values (v_user_id, v_today, 'quiz')
  on conflict (user_id, day) do nothing;

  -- Quest writes are idempotent: the targets are all one-off daily events.
  insert into public.daily_quests (user_id, quest_date, quest_key, target, reward_gems)
  values
    (v_user_id, v_today, 'complete_zone', 1, 5),
    (v_user_id, v_today, 'high_score', 1, 5),
    (v_user_id, v_today, 'review_zone', 1, 5)
  on conflict (user_id, quest_date, quest_key) do nothing;

  update public.daily_quests
  set progress = greatest(progress, 1)
  where user_id = v_user_id
    and quest_date = v_today
    and quest_key = 'complete_zone';

  if v_score >= 8 then
    update public.daily_quests
    set progress = greatest(progress, 1)
    where user_id = v_user_id
      and quest_date = v_today
      and quest_key = 'high_score';
  end if;

  if v_is_review then
    update public.daily_quests
    set progress = greatest(progress, 1)
    where user_id = v_user_id
      and quest_date = v_today
      and quest_key = 'review_zone';
  end if;

  v_zone_status := case when v_percentage >= 80 then 'mastered' else 'in_progress' end;

  update public.zones
  set mastery_score = v_percentage,
      status = v_zone_status
  where id = p_zone_id;

  if v_percentage >= coalesce(v_zone.unlock_threshold, 70) then
    update public.zones
    set status = 'available'
    where id = (
      select next_zone.id
      from public.zones as next_zone
      where next_zone.island_id = v_zone.island_id
        and next_zone.zone_order = v_zone.zone_order + 1
        and next_zone.status = 'locked'
    )
    and status = 'locked';
    v_next_zone_unlocked := found;
  end if;

  v_review_days := case
    when v_score = v_total_questions then 7
    when v_score >= 7 then 3
    else 1
  end;

  select repetitions
  into v_existing_repetitions
  from public.review_schedule
  where user_id = v_user_id
    and zone_id = p_zone_id
  for update;

  insert into public.review_schedule (
    user_id, zone_id, next_review_date, interval_days, repetitions, last_reviewed_at
  )
  values (
    v_user_id, p_zone_id, v_today + v_review_days, v_review_days,
    coalesce(v_existing_repetitions, 0) + 1, now()
  )
  on conflict (user_id, zone_id) do update set
    next_review_date = excluded.next_review_date,
    interval_days = excluded.interval_days,
    repetitions = excluded.repetitions,
    last_reviewed_at = excluded.last_reviewed_at;

  select count(*)::integer, count(*) filter (where status = 'mastered')::integer
  into v_total_zones, v_mastered_zones
  from public.zones
  where island_id = v_zone.island_id;

  update public.islands
  set total_zones = v_total_zones,
      mastered_zones = v_mastered_zones,
      progress_percentage = case
        when v_total_zones > 0 then (v_mastered_zones::numeric / v_total_zones) * 100
        else 0
      end
  where id = v_zone.island_id;

  return jsonb_build_object(
    'attemptId', v_attempt_id,
    'score', v_score,
    'totalQuestions', v_total_questions,
    'percentage', v_percentage,
    'xpEarned', v_xp_earned,
    'gemsEarned', v_gems_earned,
    'energyUsed', v_energy_used,
    'isReview', v_is_review,
    'leveledUp', v_next_level > v_previous_level,
    'streakExtended', v_current_streak > v_previous_streak,
    'freezeUsed', v_freeze_used,
    'streakUpdated', v_profile.last_study_date is distinct from v_today,
    'nextZoneUnlocked', v_next_zone_unlocked,
    'reviewScheduled', true,
    'zoneStatus', v_zone_status,
    'review', v_review,
    'profile', jsonb_build_object(
      'xp', v_next_xp,
      'level', v_next_level,
      'currentStreak', v_current_streak,
      'longestStreak', greatest(coalesce(v_profile.longest_streak, 0), v_current_streak),
      'lastStudyDate', v_today,
      'energy', v_energy,
      'energyLastRefill', v_energy_last_refill,
      'gems', coalesce(v_profile.gems, 0) + v_gems_earned,
      'streakFreezesAvailable', case
        when v_freeze_used then v_freezes
        else v_profile.streak_freezes_available
      end,
      'dailyGoalMinutes', v_profile.daily_goal_minutes,
      'todayStudySeconds', case
        when v_profile.last_study_date = v_today
          then coalesce(v_profile.today_study_seconds, 0) + v_credited_seconds
        else v_credited_seconds
      end,
      'timezone', v_timezone,
      'reminderTime', v_profile.reminder_time,
      'notificationsEnabled', v_profile.notifications_enabled,
      'onboarded', v_profile.onboarded,
      'displayName', v_profile.display_name
    )
  );
end;
$$;

revoke all on function public.submit_quiz_attempt(uuid, uuid, jsonb, integer) from public;
grant execute on function public.submit_quiz_attempt(uuid, uuid, jsonb, integer) to authenticated;

notify pgrst, 'reload schema';

-- ---------------------------------------------------------------------------
-- Study heatmap, aggregated in SQL
-- ---------------------------------------------------------------------------

create or replace function public.study_heatmap()
returns table(day date, minutes integer)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_tz text;
begin
  if v_user_id is null then
    raise exception 'Authentication is required';
  end if;

  select coalesce(nullif(timezone, ''), 'UTC') into v_tz
  from public.user_profiles
  where user_id = v_user_id;

  if not found then
    return;
  end if;

  return query
  select (a.completed_at at time zone v_tz)::date as day,
         sum(greatest(1, round(a.duration_seconds / 60.0)))::integer as minutes
  from public.quiz_attempts as a
  where a.user_id = v_user_id
    and a.completed_at >= ((now() at time zone v_tz)::date - 364)
  group by 1
  order by 1;
end;
$$;

revoke all on function public.study_heatmap() from public, anon;
grant execute on function public.study_heatmap() to authenticated;

-- ---------------------------------------------------------------------------
-- Append-only quizzes: supporting index + one-time retention cleanup
-- ---------------------------------------------------------------------------

create index if not exists quizzes_zone_user_created_idx
  on public.quizzes (zone_id, user_id, created_at desc);

delete from public.quizzes q
where not exists (
    select 1 from public.quiz_attempts a where a.quiz_id = q.id
  )
  and q.id not in (
    select distinct on (zone_id, user_id) id
    from public.quizzes
    order by zone_id, user_id, created_at desc
  );

-- ---------------------------------------------------------------------------
-- DB-level mirrors of the profile function's validation
-- ---------------------------------------------------------------------------

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'user_profiles_daily_goal_check'
  ) then
    alter table public.user_profiles
      add constraint user_profiles_daily_goal_check
      check (daily_goal_minutes between 5 and 180);
  end if;

  if not exists (
    select 1 from pg_constraint where conname = 'islands_extracted_text_len_check'
  ) then
    alter table public.islands
      add constraint islands_extracted_text_len_check
      check (extracted_text is null or char_length(extracted_text) <= 2000000);
  end if;
end;
$$;

create or replace function public.validate_user_profile_fields()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if new.timezone is not null and new.timezone <> ''
     and not exists (select 1 from pg_timezone_names() where name = new.timezone) then
    raise exception 'Choose a valid timezone';
  end if;
  return new;
end;
$$;

revoke all on function public.validate_user_profile_fields() from public, anon, authenticated;

drop trigger if exists user_profiles_validate_fields on public.user_profiles;
create trigger user_profiles_validate_fields
  before insert or update of timezone on public.user_profiles
  for each row execute function public.validate_user_profile_fields();

-- ---------------------------------------------------------------------------
-- Least privilege: trigger-internal functions and TRUNCATE
-- ---------------------------------------------------------------------------

revoke execute on function public.handle_new_memorisle_user() from public, anon, authenticated;
revoke execute on function public.rls_auto_enable() from public, anon, authenticated;
revoke truncate on all tables in schema public from authenticated;

notify pgrst, 'reload schema';

commit;
