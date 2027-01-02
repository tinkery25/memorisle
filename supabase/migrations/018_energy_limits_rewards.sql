-- 018_energy_limits_rewards.sql
--
-- Energy limits rewards, never learning:
--   * A first attempt scoring at/above the free-pass threshold (70%) costs
--     0 energy and earns full XP/gems, even at 0 energy.
--   * A below-threshold first attempt costs 1 energy when energy is available.
--   * At 0 energy, a below-threshold first attempt is zero-energy practice:
--     50% XP, 0 quiz gems, with full learning progress (mastery, unlocks,
--     streak, quests, credited time).
--   * Reviews and repeat practice stay free with 0 XP / 0 quiz gems.
--   * No submit is ever blocked for low energy and energy never goes negative.
--   * get_quiz_access() previews the rule for the quiz screen; it applies the
--     same passive refill as submit so preview and submit agree.
--   * record_practice_start() records practice_started_at_zero at most once
--     per user, zone and local day.
--   * product_events stores the four tuning events; submit writes
--     energy_hit_zero, quiz_score_bucket and returned_within_24h.
--
-- Safe to run more than once.

begin;

create index if not exists quiz_attempts_user_zone_idx
  on public.quiz_attempts (user_id, zone_id);

-- ---------------------------------------------------------------------------
-- Product telemetry (first-party, no quiz content or PII)
-- ---------------------------------------------------------------------------

create table if not exists public.product_events (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.users(id) on delete cascade,
  name text not null,
  properties jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  constraint product_events_name_check check (name in (
    'energy_hit_zero',
    'practice_started_at_zero',
    'returned_within_24h',
    'quiz_score_bucket'
  ))
);

create index if not exists product_events_user_name_created_idx
  on public.product_events (user_id, name, created_at desc);
create index if not exists product_events_name_created_idx
  on public.product_events (name, created_at desc);

alter table public.product_events enable row level security;
revoke all on table public.product_events from public, anon, authenticated;
grant all on table public.product_events to service_role;

-- ---------------------------------------------------------------------------
-- Pre-quiz access preview
-- ---------------------------------------------------------------------------

create or replace function public.get_quiz_access(p_zone_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  c_energy_max constant integer := 5;
  c_energy_refill_cost constant integer := 40;
  c_energy_refill_hours constant integer := 6;
  c_free_pass_threshold_pct constant integer := 70;
  c_first_attempt_energy_cost constant integer := 1;
  c_zero_energy_xp_multiplier constant numeric := 0.5;
  c_zero_energy_quiz_gems constant integer := 0;
  v_user_id uuid := auth.uid();
  v_profile public.user_profiles%rowtype;
  v_zone public.zones%rowtype;
  v_timezone text;
  v_today date;
  v_is_first_attempt boolean;
  v_energy integer;
  v_gems integer;
  v_refill_used_today boolean;
  v_can_afford boolean;
  v_missing_gems integer;
  v_next_refill_at timestamptz;
begin
  if v_user_id is null then
    raise exception 'Authentication is required';
  end if;

  if p_zone_id is null then
    raise exception 'Study zone was not found';
  end if;

  select z.*
  into v_zone
  from public.zones as z
  join public.islands as i on i.id = z.island_id
  where z.id = p_zone_id
    and i.user_id = v_user_id;

  if not found then
    raise exception 'Study zone was not found';
  end if;

  if v_zone.status not in ('available', 'in_progress', 'review_due', 'mastered') then
    raise exception 'This zone is still locked';
  end if;

  -- Apply (and persist) passive refill first so preview matches submit.
  select * into v_profile from public.refill_energy();
  if v_profile.user_id is null then
    raise exception 'Study profile was not found';
  end if;

  v_timezone := coalesce(nullif(v_profile.timezone, ''), 'UTC');
  v_today := public.memorisle_local_date(v_timezone);
  v_energy := coalesce(v_profile.energy, 0);
  v_gems := coalesce(v_profile.gems, 0);

  v_is_first_attempt := not (
    coalesce(v_zone.mastery_score, 0) > 0
    or exists (
      select 1
      from public.quiz_attempts as previous
      where previous.user_id = v_user_id
        and previous.zone_id = p_zone_id
    )
  );

  v_refill_used_today := exists (
    select 1
    from public.gem_transactions as gt
    where gt.user_id = v_user_id
      and gt.reason = 'energy_refill'
      and public.memorisle_local_date(v_timezone, gt.created_at) = v_today
  );

  v_can_afford := v_gems >= c_energy_refill_cost;
  v_missing_gems := greatest(c_energy_refill_cost - v_gems, 0);
  v_next_refill_at := case
    when v_energy < c_energy_max then
      coalesce(v_profile.energy_last_refill, now()) + make_interval(hours => c_energy_refill_hours)
    else null
  end;

  return jsonb_build_object(
    'zoneId', p_zone_id,
    'isFirstAttempt', v_is_first_attempt,
    'energy', v_energy,
    'energyMax', c_energy_max,
    'gems', v_gems,
    'freeScoreThresholdPct', c_free_pass_threshold_pct,
    'firstAttemptEnergyCost', c_first_attempt_energy_cost,
    'zeroEnergyXpMultiplier', c_zero_energy_xp_multiplier,
    'zeroEnergyQuizGems', c_zero_energy_quiz_gems,
    'mode', case when v_is_first_attempt then 'first_attempt' else 'review' end,
    'showOutOfEnergy', v_is_first_attempt and v_energy < 1,
    'showCostBriefing', v_is_first_attempt and v_energy >= 1,
    'nextRefillAt', v_next_refill_at,
    'refill', jsonb_build_object(
      'cost', c_energy_refill_cost,
      'usedToday', v_refill_used_today,
      'canAfford', v_can_afford,
      'missingGems', v_missing_gems,
      'available', v_energy < c_energy_max and not v_refill_used_today and v_can_afford
    )
  );
end;
$$;

revoke all on function public.get_quiz_access(uuid) from public, anon;
grant execute on function public.get_quiz_access(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Idempotent practice-start telemetry
-- ---------------------------------------------------------------------------

create or replace function public.record_practice_start(p_zone_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_profile public.user_profiles%rowtype;
  v_zone public.zones%rowtype;
  v_is_first_attempt boolean;
  v_timezone text;
  v_today date;
  v_event_id bigint;
begin
  if v_user_id is null then
    raise exception 'Authentication is required';
  end if;

  if p_zone_id is null then
    raise exception 'Study zone was not found';
  end if;

  select z.*
  into v_zone
  from public.zones as z
  join public.islands as i on i.id = z.island_id
  where z.id = p_zone_id
    and i.user_id = v_user_id;

  if not found then
    raise exception 'Study zone was not found';
  end if;

  if v_zone.status not in ('available', 'in_progress', 'review_due', 'mastered') then
    raise exception 'This zone is still locked';
  end if;

  -- refill_energy() locks the profile row; the lock is held until this
  -- transaction ends, so concurrent starts serialize on the duplicate check.
  select * into v_profile from public.refill_energy();
  if v_profile.user_id is null then
    raise exception 'Study profile was not found';
  end if;

  v_is_first_attempt := not (
    coalesce(v_zone.mastery_score, 0) > 0
    or exists (
      select 1
      from public.quiz_attempts as previous
      where previous.user_id = v_user_id
        and previous.zone_id = p_zone_id
    )
  );

  if not v_is_first_attempt then
    return jsonb_build_object('recorded', false, 'reason', 'not_first_attempt');
  end if;

  if coalesce(v_profile.energy, 0) >= 1 then
    return jsonb_build_object('recorded', false, 'reason', 'has_energy');
  end if;

  v_timezone := coalesce(nullif(v_profile.timezone, ''), 'UTC');
  v_today := public.memorisle_local_date(v_timezone);

  -- Idempotent per user, zone and local day.
  if exists (
    select 1
    from public.product_events as e
    where e.user_id = v_user_id
      and e.name = 'practice_started_at_zero'
      and e.properties->>'zoneId' = p_zone_id::text
      and public.memorisle_local_date(v_timezone, e.created_at) = v_today
  ) then
    return jsonb_build_object('recorded', false, 'reason', 'already_recorded');
  end if;

  insert into public.product_events (user_id, name, properties)
  values (
    v_user_id,
    'practice_started_at_zero',
    jsonb_build_object('zoneId', p_zone_id, 'surface', 'out_of_energy_screen')
  )
  returning id into v_event_id;

  return jsonb_build_object('recorded', true, 'eventId', v_event_id);
end;
$$;

revoke all on function public.record_practice_start(uuid) from public, anon;
grant execute on function public.record_practice_start(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- submit_quiz_attempt: score-dependent energy, zero-energy practice rewards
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
  c_energy_max constant integer := 5;
  c_energy_refill_hours constant integer := 6;
  c_free_pass_threshold_pct constant integer := 70;
  c_first_attempt_energy_cost constant integer := 1;
  c_zero_energy_xp_multiplier constant numeric := 0.5;
  c_zero_energy_quiz_gems constant integer := 0;
  c_quiz_xp_per_correct constant integer := 10;
  c_quiz_perfect_xp_bonus constant integer := 25;
  c_quiz_gems_base constant integer := 1;
  c_quiz_gems_perfect constant integer := 5;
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
  v_energy_before integer := 0;
  v_energy_earned integer;
  v_energy_used integer := 0;
  v_energy_last_refill timestamptz;
  v_full_xp integer;
  v_full_gems integer;
  v_xp_earned integer := 0;
  v_gems_earned integer := 0;
  v_next_xp integer;
  v_percentage integer;
  v_zone_status text;
  v_next_zone_unlocked boolean := false;
  v_review_days integer;
  v_attempt_id uuid;
  v_total_zones integer;
  v_mastered_zones integer;
  v_existing_repetitions integer;
  v_is_first_attempt boolean := false;
  v_is_review boolean := false;
  v_energy_outcome text;
  v_credited_seconds integer := 0;
  v_freeze_used boolean := false;
  v_freezes integer;
  v_review jsonb := '[]'::jsonb;
  v_score_bucket text;
  v_prior_zero_event_id bigint;
  v_prior_zero_at timestamptz;
  v_hit_zero_event_id bigint;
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
    -- question while it is still inside the six-hour attempt window. Only
    -- questions never checked (or whose recorded answer expired) fall back
    -- to the submitted option, which keeps direct RPC callers and older
    -- clients working.
    select c.selected_option
    into v_checked_selected
    from public.quiz_answer_checks as c
    where c.user_id = v_user_id
      and c.quiz_id = p_quiz_id
      and c.question_index = v_index
      and c.checked_at >= now() - interval '6 hours';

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

  -- Pair a return with the most recent prior hit-zero event that has not
  -- already produced a returned_within_24h event. Queried before this submit
  -- inserts its own events so a submit never pairs with itself.
  select e.id, e.created_at
  into v_prior_zero_event_id, v_prior_zero_at
  from public.product_events as e
  where e.user_id = v_user_id
    and e.name = 'energy_hit_zero'
    and e.created_at >= now() - interval '24 hours'
    and not exists (
      select 1
      from public.product_events as r
      where r.user_id = v_user_id
        and r.name = 'returned_within_24h'
        and r.properties->>'hitZeroEventId' = e.id::text
    )
  order by e.created_at desc, e.id desc
  limit 1;

  -- A second (or later) attempt on a zone is review/repeat practice: it costs
  -- no energy and earns no XP or quiz gems.
  v_is_first_attempt := not (
    coalesce(v_zone.mastery_score, 0) > 0
    or exists (
      select 1
      from public.quiz_attempts as previous
      where previous.user_id = v_user_id
        and previous.zone_id = p_zone_id
    )
  );
  v_is_review := not v_is_first_attempt;
  v_credited_seconds := case when v_is_first_attempt then p_time_spent_seconds else 0 end;

  v_energy := coalesce(v_profile.energy, 0);
  v_energy_last_refill := coalesce(v_profile.energy_last_refill, now());
  v_energy_earned := floor(
    extract(epoch from (now() - v_energy_last_refill)) / (c_energy_refill_hours * 3600)
  )::integer;

  if v_energy_earned > 0 then
    v_energy := least(c_energy_max, v_energy + v_energy_earned);
    v_energy_last_refill := case
      when v_energy >= c_energy_max then now()
      else v_energy_last_refill + make_interval(hours => v_energy_earned * c_energy_refill_hours)
    end;
  end if;

  v_energy_before := v_energy;

  -- Auto-spend one freeze for exactly one missed day. A longer gap is a real
  -- break; freezes should not silently erase a week away.
  v_previous_streak := coalesce(v_profile.current_streak, 0);
  v_last_study_date := v_profile.last_study_date;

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
  v_full_xp := v_score * c_quiz_xp_per_correct
    + case when v_score = v_total_questions then c_quiz_perfect_xp_bonus else 0 end;
  v_full_gems := case
    when v_score = v_total_questions then c_quiz_gems_perfect
    else c_quiz_gems_base
  end;

  if v_is_first_attempt then
    if v_percentage >= c_free_pass_threshold_pct then
      -- Free pass: full rewards, no energy cost, whether or not energy is 0.
      v_energy_used := 0;
      v_energy_outcome := 'free_pass';
      v_xp_earned := v_full_xp;
      v_gems_earned := v_full_gems;
    elsif v_energy_before >= c_first_attempt_energy_cost then
      -- Below threshold with energy available: charge 1 energy.
      v_energy := v_energy - c_first_attempt_energy_cost;
      v_energy_used := c_first_attempt_energy_cost;
      v_energy_outcome := 'charged';
      v_xp_earned := v_full_xp;
      v_gems_earned := v_full_gems;
    else
      -- Below threshold at 0 energy: zero-energy practice, never blocked.
      v_energy_used := 0;
      v_energy_outcome := 'zero_energy_practice';
      v_xp_earned := floor(v_full_xp * c_zero_energy_xp_multiplier);
      v_gems_earned := c_zero_energy_quiz_gems;
    end if;
  else
    v_energy_used := 0;
    v_energy_outcome := 'review';
    v_xp_earned := 0;
    v_gems_earned := 0;
  end if;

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

  -- Only positive quiz gem awards belong in the ledger; reviews and
  -- zero-energy practice intentionally create no quiz gem transaction.
  if v_gems_earned > 0 then
    insert into public.gem_transactions (user_id, amount, reason)
    values (
      v_user_id,
      v_gems_earned,
      case when v_score = v_total_questions then 'perfect_score' else 'quiz_complete' end
    );
  end if;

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

  -- The attempt is complete: clear both fresh and expired recorded answers
  -- for this quiz so trying it again (practice / review) starts fresh.
  delete from public.quiz_answer_checks as c
  where c.user_id = v_user_id
    and c.quiz_id = p_quiz_id;

  -- Telemetry: score bucket on every submit, hit-zero only on 1 -> 0, and a
  -- paired return when a prior hit-zero is within 24h and still unpaired.
  v_score_bucket := case
    when v_percentage >= 100 then '100'
    when v_percentage >= 80 then '80-99'
    when v_percentage >= 70 then '70-79'
    when v_percentage >= 50 then '50-69'
    else '0-49'
  end;

  insert into public.product_events (user_id, name, properties)
  values (
    v_user_id,
    'quiz_score_bucket',
    jsonb_build_object(
      'zoneId', p_zone_id,
      'attemptId', v_attempt_id,
      'score', v_score,
      'percentage', v_percentage,
      'bucket', v_score_bucket,
      'isFirstAttempt', v_is_first_attempt,
      'energyOutcome', v_energy_outcome,
      'energyUsed', v_energy_used,
      'energyBefore', v_energy_before,
      'energyAfter', v_energy
    )
  );

  if v_energy_outcome = 'charged' and v_energy_before > 0 and v_energy = 0 then
    insert into public.product_events (user_id, name, properties)
    values (
      v_user_id,
      'energy_hit_zero',
      jsonb_build_object(
        'zoneId', p_zone_id,
        'attemptId', v_attempt_id,
        'score', v_score,
        'percentage', v_percentage,
        'scoreBucket', v_score_bucket,
        'energyBefore', v_energy_before,
        'energyAfter', v_energy,
        'energyOutcome', v_energy_outcome
      )
    )
    returning id into v_hit_zero_event_id;
  end if;

  if v_prior_zero_event_id is not null then
    insert into public.product_events (user_id, name, properties)
    values (
      v_user_id,
      'returned_within_24h',
      jsonb_build_object(
        'hitZeroEventId', v_prior_zero_event_id,
        'hoursSinceHitZero', round(extract(epoch from (now() - v_prior_zero_at)) / 3600.0, 3),
        'returnAction', 'quiz_submit',
        'energyOutcome', v_energy_outcome,
        'zoneId', p_zone_id,
        'attemptId', v_attempt_id
      )
    );
  end if;

  return jsonb_build_object(
    'attemptId', v_attempt_id,
    'score', v_score,
    'totalQuestions', v_total_questions,
    'percentage', v_percentage,
    'xpEarned', v_xp_earned,
    'gemsEarned', v_gems_earned,
    'energyUsed', v_energy_used,
    'energyOutcome', v_energy_outcome,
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
