-- 007_security_hardening.sql
--
-- Pre-launch hardening:
--   * per-user AI quotas (cost / worker exhaustion)
--   * authoritative progression writes moved behind SECURITY DEFINER RPCs
--   * quiz answer keys no longer readable by the browser
--   * locked zones cannot be scored
--   * RPCs no longer executable by PUBLIC / anon
--
-- Safe to run more than once.

begin;

-- ---------------------------------------------------------------------------
-- AI usage quota
-- ---------------------------------------------------------------------------

create table if not exists public.ai_usage (
  user_id uuid not null references public.users(id) on delete cascade,
  day date not null default current_date,
  kind text not null,
  count integer not null default 0,
  primary key (user_id, day, kind)
);

-- Add the cascade to a table created by an earlier run of this migration.
do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conrelid = 'public.ai_usage'::regclass
      and contype = 'f'
  ) then
    alter table public.ai_usage
      add constraint ai_usage_user_id_fkey
      foreign key (user_id) references public.users(id) on delete cascade;
  end if;
end;
$$;

alter table public.ai_usage enable row level security;
revoke all on public.ai_usage from authenticated, anon;

create or replace function public.consume_ai_quota(p_kind text, p_limit integer default 20)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_count integer;
begin
  if v_user_id is null then
    raise exception 'Authentication is required';
  end if;
  if p_kind is null or length(trim(p_kind)) = 0 then
    raise exception 'Quota kind is required';
  end if;
  -- Only the kinds the functions actually use. Without this an authenticated
  -- caller could create unbounded distinct rows with random kind strings.
  if p_kind not in ('quiz', 'zones', 'quiz-legacy', 'zones-legacy', 'ocr', 'pdf') then
    raise exception 'Unknown AI quota kind';
  end if;

  insert into public.ai_usage (user_id, day, kind, count)
  values (v_user_id, current_date, left(p_kind, 40), 1)
  on conflict (user_id, day, kind)
  do update set count = public.ai_usage.count + 1
  returning count into v_count;

  if v_count > least(greatest(1, coalesce(p_limit, 20)), 1000) then
    raise exception 'Daily AI limit reached';
  end if;
end;
$$;

revoke all on function public.consume_ai_quota(text, integer) from public, anon;
grant execute on function public.consume_ai_quota(text, integer) to authenticated;

-- ---------------------------------------------------------------------------
-- Energy refill, now a definer write instead of a client column update
-- ---------------------------------------------------------------------------

create or replace function public.refill_energy()
returns public.user_profiles
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_row public.user_profiles%rowtype;
  v_earned integer;
begin
  if v_user_id is null then
    raise exception 'Authentication is required';
  end if;

  select * into v_row
  from public.user_profiles
  where user_id = v_user_id
  for update;

  if not found then
    raise exception 'Study profile was not found';
  end if;

  if coalesce(v_row.energy, 0) >= 5 then
    return v_row;
  end if;

  v_earned := floor(
    extract(epoch from (now() - coalesce(v_row.energy_last_refill, now()))) / 21600
  )::integer;

  if v_earned <= 0 then
    return v_row;
  end if;

  v_row.energy := least(5, coalesce(v_row.energy, 0) + v_earned);
  v_row.energy_last_refill := case
    when v_row.energy >= 5 then now()
    else coalesce(v_row.energy_last_refill, now()) + make_interval(hours => v_earned * 6)
  end;

  update public.user_profiles
  set energy = v_row.energy,
      energy_last_refill = v_row.energy_last_refill
  where user_id = v_user_id
  returning * into v_row;

  return v_row;
end;
$$;

revoke all on function public.refill_energy() from public, anon;
grant execute on function public.refill_energy() to authenticated;

-- ---------------------------------------------------------------------------
-- Quiz reads no longer expose correctOption
-- ---------------------------------------------------------------------------

create or replace function public.get_zone_quiz(p_zone_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_quiz public.quizzes%rowtype;
begin
  if v_user_id is null then
    raise exception 'Authentication is required';
  end if;
  if p_zone_id is null then
    raise exception 'Study zone was not found';
  end if;

  if not exists (
    select 1
    from public.zones z
    join public.islands i on i.id = z.island_id
    where z.id = p_zone_id and i.user_id = v_user_id
  ) then
    raise exception 'Study zone was not found';
  end if;

  select q.*
  into v_quiz
  from public.quizzes q
  where q.zone_id = p_zone_id
    and q.user_id = v_user_id
    and jsonb_typeof(q.questions) = 'array'
    and jsonb_array_length(q.questions) = 10
  order by q.created_at desc
  limit 1;

  if not found then
    return null;
  end if;

  return jsonb_build_object(
    'id', v_quiz.id,
    'zoneId', v_quiz.zone_id,
    'questions', (
      select jsonb_agg(elem - 'correctOption' - 'explanation' order by ord)
      from jsonb_array_elements(v_quiz.questions) with ordinality as t(elem, ord)
    )
  );
end;
$$;

revoke all on function public.get_zone_quiz(uuid) from public, anon;
grant execute on function public.get_zone_quiz(uuid) to authenticated;

-- Only the edge function, running with the service role, may persist a quiz.
-- The browser can never supply its own questions/answer key.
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

  delete from public.quizzes
  where zone_id = p_zone_id and user_id = p_user_id;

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

-- ---------------------------------------------------------------------------
-- Zone map replacement, now one definer transaction
-- ---------------------------------------------------------------------------

create or replace function public.replace_island_zones(
  p_island_id uuid,
  p_zones jsonb
)
returns setof public.zones
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
begin
  if v_user_id is null then
    raise exception 'Authentication is required';
  end if;

  if not exists (
    select 1 from public.islands
    where id = p_island_id and user_id = v_user_id
  ) then
    raise exception 'Island was not found';
  end if;

  if not exists (
    select 1 from public.islands
    where id = p_island_id and user_id = v_user_id and text_reviewed
  ) then
    raise exception 'Review the extracted notes before generating zones';
  end if;

  if jsonb_typeof(p_zones) <> 'array'
     or jsonb_array_length(p_zones) < 1
     or jsonb_array_length(p_zones) > 15 then
    raise exception 'Gemini returned an invalid zone map';
  end if;

  delete from public.zones where island_id = p_island_id;

  insert into public.zones (
    island_id, zone_order, title, chunk_text, status, unlock_threshold
  )
  select
    p_island_id,
    ord,
    coalesce(elem->>'title', 'Study zone'),
    coalesce(elem->>'chunkText', ''),
    case when ord = 1 then 'available' else 'locked' end,
    70
  from jsonb_array_elements(p_zones) with ordinality as t(elem, ord);

  update public.islands
  set total_zones = jsonb_array_length(p_zones),
      mastered_zones = 0,
      progress_percentage = 0
  where id = p_island_id;

  return query
    select * from public.zones
    where island_id = p_island_id
    order by zone_order;
end;
$$;

revoke all on function public.replace_island_zones(uuid, jsonb) from public, anon;
grant execute on function public.replace_island_zones(uuid, jsonb) to authenticated;

-- ---------------------------------------------------------------------------
-- Atomic attempt scoring, with a locked-zone guard and per-question review
-- ---------------------------------------------------------------------------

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
  p_time_spent_seconds := least(greatest(p_time_spent_seconds, 0), 3600);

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
  v_today := public.quizforge_local_date(v_timezone);
  v_yesterday := v_today - 1;

  -- A second (or later) attempt on a zone is practice/review: it does not cost
  -- energy, because reviews are the habit the schedule is trying to build.
  v_is_review := coalesce(v_zone.mastery_score, 0) > 0
    or exists (
      select 1 from public.quiz_attempts as previous
      where previous.user_id = v_user_id
        and previous.zone_id = p_zone_id
    );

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

  -- A perfect first attempt refunds its energy point: mastery is the reward,
  -- not a punishment for finishing.
  if v_score = v_total_questions and v_energy_used = 1 then
    v_energy := least(5, v_energy + 1);
    v_energy_used := 0;
    if v_energy >= 5 then
      v_energy_last_refill := now();
    end if;
  end if;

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
  v_xp_earned := v_score * 10 + case when v_score = v_total_questions then 25 else 0 end;
  v_gems_earned := case when v_score = v_total_questions then 5 else 1 end;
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
          then coalesce(v_profile.today_study_seconds, 0) + p_time_spent_seconds
        else p_time_spent_seconds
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
          then coalesce(v_profile.today_study_seconds, 0) + p_time_spent_seconds
        else p_time_spent_seconds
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

-- ---------------------------------------------------------------------------
-- Narrow write grants: the browser no longer writes authoritative state
-- ---------------------------------------------------------------------------

revoke insert, update, delete on public.users from authenticated;
grant insert (id, email, full_name) on public.users to authenticated;
grant update (email, full_name) on public.users to authenticated;

revoke insert, update, delete on public.user_profiles from authenticated;
grant insert (user_id) on public.user_profiles to authenticated;
grant update (
  display_name, timezone, reminder_time,
  notifications_enabled, onboarded, daily_goal_minutes
) on public.user_profiles to authenticated;

revoke insert, update, delete on public.islands from authenticated;
grant insert (
  user_id, title, file_type, file_url, extracted_text,
  extracted_text_confidence, extracted_text_words, text_reviewed
) on public.islands to authenticated;
grant update (
  title, extracted_text, text_reviewed, extracted_text_words
) on public.islands to authenticated;

revoke insert, update, delete on public.zones from authenticated;
revoke insert, update, delete on public.quizzes from authenticated;
revoke insert, update, delete on public.quiz_attempts from authenticated;
revoke insert, update, delete on public.review_schedule from authenticated;
revoke insert, update, delete on public.gem_transactions from authenticated;
revoke insert, update, delete on public.study_days from authenticated;
revoke insert, update, delete on public.daily_quests from authenticated;

-- The browser has no reason to read raw quiz rows anymore.
revoke select on public.quizzes from authenticated;

-- ---------------------------------------------------------------------------
-- RPC execution surface
-- ---------------------------------------------------------------------------

revoke all on function public.ensure_daily_quests(text) from public, anon;
revoke all on function public.claim_daily_quest(uuid) from public, anon;
revoke all on function public.purchase_streak_freeze() from public, anon;
revoke all on function public.quizforge_local_date(text, timestamptz) from public, anon;

grant execute on function public.ensure_daily_quests(text) to authenticated;
grant execute on function public.claim_daily_quest(uuid) to authenticated;
grant execute on function public.purchase_streak_freeze() to authenticated;
grant execute on function public.quizforge_local_date(text, timestamptz) to authenticated;

-- Account deletion is now handled by the delete-account edge function with the
-- service role. The browser cannot delete its own auth row and skip storage
-- cleanup. The service-only helper takes the id after the function has verified
-- the bearer token.
create or replace function public.delete_account_for(p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_user_id is null then
    raise exception 'not authenticated' using errcode = '42501';
  end if;

  delete from public.users where id = p_user_id;
  delete from auth.users where id = p_user_id;
end;
$$;

revoke all on function public.delete_account() from public, anon, authenticated;
revoke all on function public.delete_account_for(uuid) from public, anon, authenticated;
grant execute on function public.delete_account_for(uuid) to service_role;

alter default privileges in schema public
  revoke execute on functions from public;

commit;
