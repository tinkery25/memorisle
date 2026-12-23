-- 016_quiz_answer_checks.sql
--
-- Instant, Duolingo-style answer feedback without letting a learner farm XP or
-- gems by probing options:
--   * check_quiz_answer() reveals whether the selected option is right (plus
--     the correct answer and explanation) and records the FIRST selected
--     option per (user, quiz, question index). Repeating the call, including
--     with a different option, returns the recorded result unchanged.
--   * submit_quiz_attempt() scores from those recorded first answers and only
--     falls back to the submitted answers for questions never checked.
--   * The recorded rows belong to the in-progress attempt only: the submit
--     transaction clears them, so a practice retry on the same quiz starts
--     with a clean slate. Review / practice behaviour and every XP, gem and
--     energy amount are unchanged.
--   * quiz_answer_checks has RLS enabled with a select-own policy; the
--     browser has no insert/update/delete grant, so checks can only be written
--     through the SECURITY DEFINER RPC that verifies quiz ownership.
--
-- Safe to run more than once.

begin;

-- ---------------------------------------------------------------------------
-- First checked answers for the in-progress attempt
-- ---------------------------------------------------------------------------

create table if not exists public.quiz_answer_checks (
  user_id uuid not null references public.users(id) on delete cascade,
  quiz_id uuid not null references public.quizzes(id) on delete cascade,
  question_index integer not null check (question_index between 0 and 9),
  selected_option text not null check (char_length(btrim(selected_option)) > 0),
  checked_at timestamptz not null default now(),
  primary key (user_id, quiz_id, question_index)
);

create index if not exists quiz_answer_checks_quiz_idx
  on public.quiz_answer_checks (quiz_id);

alter table public.quiz_answer_checks enable row level security;

-- 003_grants.sql grants ALL on new tables to authenticated; writes must only
-- happen through check_quiz_answer() / submit_quiz_attempt(), so keep SELECT
-- (filtered by RLS to the caller's own rows) and revoke everything else.
revoke all on table public.quiz_answer_checks from public, anon, authenticated;
grant select on table public.quiz_answer_checks to authenticated;
grant all on table public.quiz_answer_checks to service_role;

drop policy if exists "Users can view own answer checks" on public.quiz_answer_checks;
create policy "Users can view own answer checks"
  on public.quiz_answer_checks
  for select
  to authenticated
  using (auth.uid() = user_id);

-- Returns the recorded result for the question. The first call records
-- p_selected; every later call for the same (user, quiz, question) returns
-- that same recorded outcome and never changes it.
create or replace function public.check_quiz_answer(
  p_quiz_id uuid,
  p_question_index integer,
  p_selected text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_quiz public.quizzes%rowtype;
  v_options jsonb;
  v_correct_option integer;
  v_correct_text text;
  v_explanation text;
  v_recorded_selected text;
  v_result jsonb;
begin
  if v_user_id is null then
    raise exception 'Authentication is required';
  end if;

  if p_quiz_id is null
     or p_question_index is null
     or p_question_index < 0
     or p_question_index > 9 then
    raise exception 'Quiz question was not found';
  end if;

  if p_selected is null
     or nullif(btrim(p_selected), '') is null
     or char_length(p_selected) > 2000 then
    raise exception 'A selected option is required';
  end if;

  -- Lock the quiz row so a check cannot interleave with submit_quiz_attempt
  -- (which locks the same row, scores the recorded answers and clears them).
  select q.*
  into v_quiz
  from public.quizzes as q
  where q.id = p_quiz_id
    and q.user_id = v_user_id
  for update;

  if not found then
    raise exception 'Quiz was not found';
  end if;

  if jsonb_typeof(v_quiz.questions) <> 'array'
     or jsonb_array_length(v_quiz.questions) <> 10 then
    raise exception 'Stored quiz must contain exactly 10 questions';
  end if;

  v_options := v_quiz.questions -> p_question_index -> 'options';
  v_correct_option := (v_quiz.questions -> p_question_index ->> 'correctOption')::integer;

  if v_correct_option is null
     or v_correct_option < 0
     or v_correct_option > 3
     or jsonb_typeof(v_options) <> 'array'
     or v_correct_option >= jsonb_array_length(v_options) then
    raise exception 'Stored quiz question % is malformed', p_question_index + 1;
  end if;

  v_correct_text := v_options ->> v_correct_option;
  v_explanation := nullif(btrim(coalesce(v_quiz.questions -> p_question_index ->> 'explanation', '')), '');

  -- Insert the first selection; a repeat call keeps and returns the stored row.
  -- The no-op DO UPDATE makes the first-wins read atomic under concurrency.
  insert into public.quiz_answer_checks as check_row (
    user_id, quiz_id, question_index, selected_option
  )
  values (v_user_id, p_quiz_id, p_question_index, p_selected)
  on conflict (user_id, quiz_id, question_index)
  do update set selected_option = check_row.selected_option
  returning check_row.selected_option into v_recorded_selected;

  v_result := jsonb_build_object(
    'isCorrect', v_recorded_selected = v_correct_text,
    'correctText', v_correct_text
  );
  if v_explanation is not null then
    v_result := v_result || jsonb_build_object('explanation', v_explanation);
  end if;
  return v_result;
end;
$$;

revoke all on function public.check_quiz_answer(uuid, integer, text) from public, anon;
grant execute on function public.check_quiz_answer(uuid, integer, text) to authenticated;

-- ---------------------------------------------------------------------------
-- submit_quiz_attempt: score from recorded first answers when present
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
  v_checked_selected text;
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

    -- Anti-farming: score the first option the learner checked for this
    -- question. Only questions never checked fall back to the submitted
    -- option, which keeps direct RPC callers and older clients working.
    select c.selected_option
    into v_checked_selected
    from public.quiz_answer_checks as c
    where c.user_id = v_user_id
      and c.quiz_id = p_quiz_id
      and c.question_index = v_index;

    if found then
      v_selected := v_checked_selected;
    else
      v_selected := v_answer->>'selectedOption';
    end if;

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

  -- The attempt is complete: clear the recorded first answers so trying the
  -- same quiz again (practice / review) starts a fresh in-progress attempt.
  delete from public.quiz_answer_checks as c
  where c.user_id = v_user_id
    and c.quiz_id = p_quiz_id;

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

revoke all on function public.submit_quiz_attempt(uuid, uuid, jsonb, integer) from public, anon;
grant execute on function public.submit_quiz_attempt(uuid, uuid, jsonb, integer) to authenticated;

notify pgrst, 'reload schema';

commit;

