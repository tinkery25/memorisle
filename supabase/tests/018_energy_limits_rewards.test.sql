-- 018_energy_limits_rewards.test.sql
--
-- Postgres function tests for migration 018:
--   * free-pass first attempts (>= 70%) cost 0 energy and earn full rewards,
--     including at 0 energy;
--   * below-threshold first attempts charge 1 energy when available, and
--     become zero-energy practice (50% XP, 0 quiz gems) at 0 energy;
--   * reviews/repeat practice stay free with 0 XP / 0 quiz gems;
--   * zero-energy practice keeps mastery, unlocks, streak, quest progress and
--     credited time; quest gems remain claimable at 0 energy;
--   * get_quiz_access previews the same rules and applies passive refill;
--   * record_practice_start is idempotent per user + zone + local day;
--   * product_events records hit-zero, score buckets and 24h returns;
--   * gem ledger rows exist only for positive quiz gem awards;
--   * grants/RLS match the security model.
--
-- Runs inside one transaction and rolls back, so it is safe to run repeatedly.
-- Execute with the DB test runner: npm run test:db

begin;

create function pg_temp.correct_text(p_prefix text, p_index integer)
returns text
language sql
immutable
as $$
  select p_prefix || ' q' || (p_index + 1) || ' ' || substr('ABCD', (p_index % 4) + 1, 1);
$$;

create function pg_temp.wrong_text(p_prefix text, p_index integer)
returns text
language sql
immutable
as $$
  select p_prefix || ' q' || (p_index + 1) || ' ' || substr('ABCD', ((p_index + 1) % 4) + 1, 1);
$$;

create function pg_temp.questions(p_prefix text)
returns jsonb
language sql
immutable
as $$
  select jsonb_agg(
    jsonb_build_object(
      'id', p_prefix || '-q' || (i + 1),
      'prompt', 'Question ' || (i + 1),
      'options', jsonb_build_array(
        p_prefix || ' q' || (i + 1) || ' A',
        p_prefix || ' q' || (i + 1) || ' B',
        p_prefix || ' q' || (i + 1) || ' C',
        p_prefix || ' q' || (i + 1) || ' D'
      ),
      'correctOption', i % 4,
      'explanation', 'Why q' || (i + 1) || ' works.',
      'difficulty', 'remember'
    )
    order by i
  )
  from generate_series(0, 9) as g(i);
$$;

-- Exactly p_correct of the ten submitted answers are right.
create function pg_temp.answers(p_prefix text, p_correct integer)
returns jsonb
language sql
immutable
as $$
  select jsonb_agg(
    jsonb_build_object(
      'questionIndex', i,
      'selectedOption', case
        when i < p_correct then pg_temp.correct_text(p_prefix, i)
        else pg_temp.wrong_text(p_prefix, i)
      end
    )
    order by i
  )
  from generate_series(0, 9) as g(i);
$$;

-- Scenario fixtures: one learner with a two-zone island and a quiz per zone.
create temp table fx (
  name text primary key,
  user_id uuid not null,
  island_id uuid not null,
  zone_id uuid not null,
  quiz_id uuid not null,
  next_zone_id uuid not null,
  next_quiz_id uuid not null
) on commit drop;

grant select on table pg_temp.fx to authenticated;

create function pg_temp.seed(
  p_name text,
  p_energy integer,
  p_gems integer,
  p_last_refill timestamptz default now(),
  p_unlock integer default 70
)
returns void
language plpgsql
as $$
declare
  v_user uuid := gen_random_uuid();
  v_island uuid := gen_random_uuid();
  v_zone uuid := gen_random_uuid();
  v_next_zone uuid := gen_random_uuid();
  v_quiz uuid := gen_random_uuid();
  v_next_quiz uuid := gen_random_uuid();
  v_prefix text := p_name || '-Q';
begin
  insert into public.users (id, email, full_name)
  values (v_user, p_name || '@memorisle.test', 'Learner ' || p_name);

  insert into public.user_profiles (
    user_id, energy, gems, energy_last_refill, timezone, xp, level,
    current_streak, longest_streak, streak_freezes_available
  ) values (
    v_user, p_energy, p_gems, p_last_refill, 'UTC', 0, 1, 0, 0, 1
  );

  insert into public.islands (id, user_id, title, file_type, text_reviewed)
  values (v_island, v_user, p_name || ' island', 'pdf', true);

  insert into public.zones (
    id, island_id, zone_order, title, chunk_text, status, unlock_threshold
  ) values
    (v_zone, v_island, 1, p_name || ' zone 1', 'notes', 'available', p_unlock),
    (v_next_zone, v_island, 2, p_name || ' zone 2', 'notes', 'locked', p_unlock);

  insert into public.quizzes (id, zone_id, user_id, questions, created_at) values
    (v_quiz, v_zone, v_user, pg_temp.questions(v_prefix), now()),
    (v_next_quiz, v_next_zone, v_user, pg_temp.questions(v_prefix || 'N'), now());

  insert into pg_temp.fx (name, user_id, island_id, zone_id, quiz_id, next_zone_id, next_quiz_id)
  values (p_name, v_user, v_island, v_zone, v_quiz, v_next_zone, v_next_quiz);
end;
$$;

do $$
begin
  perform pg_temp.seed('A', 5, 0, now(), 90);        -- 7/10 free pass, unlock_threshold 90
  perform pg_temp.seed('B', 5, 0);                   -- 10/10 free pass + perfect
  perform pg_temp.seed('C', 2, 0);                   -- 6/10 charged, then review
  perform pg_temp.seed('D', 1, 0);                   -- 6/10 charges last energy to 0
  perform pg_temp.seed('E', 0, 0);                   -- zero-energy practice + quests
  perform pg_temp.seed('F', 0, 0);                   -- zero-energy 8/10 free pass
  perform pg_temp.seed('G', 0, 0);                   -- zero-energy 10/10 free pass
  perform pg_temp.seed('H', 2, 0);                   -- 0/10 charged, second is review
  perform pg_temp.seed('J', 2, 0, now(), 50);        -- 6/10 charged but unlock_threshold 50
  perform pg_temp.seed('K', 0, 0, now() - interval '7 hours'); -- access heals 0 -> 1
  perform pg_temp.seed('L', 0, 0, now() - interval '7 hours'); -- submit heals 0 -> 1 then charges
  perform pg_temp.seed('M', 3, 10);                  -- access previews
  perform pg_temp.seed('N', 0, 50);                  -- access + practice + gem refill
  perform pg_temp.seed('O', 0, 0);                   -- idempotent practice start per day
  perform pg_temp.seed('P', 1, 0);                   -- hit-zero does not pair with itself
  perform pg_temp.seed('Q', 1, 0);                   -- old hit-zero (>24h) is not paired
  perform pg_temp.seed('R', 5, 0);                   -- score buckets
end $$;

set local role authenticated;

-- ---------------------------------------------------------------------------
-- 1. Free pass boundary: 7/10 at 0 energy cost (and threshold independence),
--    10/10 perfect at 0 energy cost.
-- ---------------------------------------------------------------------------
do $$
declare
  v_fx record;
  v_result jsonb;
  v_profile public.user_profiles%rowtype;
  v_next_status text;
  v_ledger integer;
begin
  select * into v_fx from pg_temp.fx where name = 'A';
  perform set_config('request.jwt.claim.sub', v_fx.user_id::text, true);
  v_result := public.submit_quiz_attempt(v_fx.quiz_id, v_fx.zone_id, pg_temp.answers('A-Q', 7), 75);
  if (v_result->>'percentage')::integer <> 70
     or (v_result->>'xpEarned')::integer <> 70
     or (v_result->>'gemsEarned')::integer <> 1
     or (v_result->>'energyUsed')::integer <> 0
     or v_result->>'energyOutcome' <> 'free_pass'
     or (v_result->>'isReview')::boolean is not false then
    raise exception 'FAIL A: 7/10 first attempt should be a free pass with full rewards: %', v_result;
  end if;
  select * into v_profile from public.user_profiles where user_id = v_fx.user_id;
  if v_profile.energy <> 5 or v_profile.xp <> 70 or v_profile.gems <> 1 or v_profile.today_study_seconds <> 75 then
    raise exception 'FAIL A: profile wrong: %', row_to_json(v_profile);
  end if;
  select status into v_next_status from public.zones where id = v_fx.next_zone_id;
  if v_next_status <> 'locked' then
    raise exception 'FAIL A: unlock_threshold 90 should keep next zone locked at 70%% (got %)', v_next_status;
  end if;
  select count(*) into v_ledger from public.gem_transactions where user_id = v_fx.user_id;
  if v_ledger <> 1 then
    raise exception 'FAIL A: expected one quiz gem ledger row, got %', v_ledger;
  end if;

  select * into v_fx from pg_temp.fx where name = 'B';
  perform set_config('request.jwt.claim.sub', v_fx.user_id::text, true);
  v_result := public.submit_quiz_attempt(v_fx.quiz_id, v_fx.zone_id, pg_temp.answers('B-Q', 10), 120);
  if (v_result->>'percentage')::integer <> 100
     or (v_result->>'xpEarned')::integer <> 125
     or (v_result->>'gemsEarned')::integer <> 5
     or (v_result->>'energyUsed')::integer <> 0
     or v_result->>'energyOutcome' <> 'free_pass'
     or v_result->>'zoneStatus' <> 'mastered' then
    raise exception 'FAIL B: 10/10 first attempt should be a mastered free pass with 125 XP + 5 gems: %', v_result;
  end if;
  select * into v_profile from public.user_profiles where user_id = v_fx.user_id;
  if v_profile.energy <> 5 or v_profile.xp <> 125 or v_profile.gems <> 5 then
    raise exception 'FAIL B: profile wrong: %', row_to_json(v_profile);
  end if;
end $$;
\echo 'PASS free-pass first attempts (>=70%) cost 0 energy and earn full rewards, including 10/10'

-- ---------------------------------------------------------------------------
-- 2. Below-threshold first attempt with energy charges 1; review stays free.
-- ---------------------------------------------------------------------------
do $$
declare
  v_fx record;
  v_result jsonb;
  v_profile public.user_profiles%rowtype;
  v_ledger integer;
begin
  select * into v_fx from pg_temp.fx where name = 'C';
  perform set_config('request.jwt.claim.sub', v_fx.user_id::text, true);

  v_result := public.submit_quiz_attempt(v_fx.quiz_id, v_fx.zone_id, pg_temp.answers('C-Q', 6), 60);
  if (v_result->>'xpEarned')::integer <> 60
     or (v_result->>'gemsEarned')::integer <> 1
     or (v_result->>'energyUsed')::integer <> 1
     or v_result->>'energyOutcome' <> 'charged'
     or (v_result->>'isReview')::boolean is not false then
    raise exception 'FAIL C: 6/10 first attempt should charge 1 energy with full rewards: %', v_result;
  end if;
  select * into v_profile from public.user_profiles where user_id = v_fx.user_id;
  if v_profile.energy <> 1 or v_profile.xp <> 60 or v_profile.gems <> 1 then
    raise exception 'FAIL C: profile wrong after charged attempt: %', row_to_json(v_profile);
  end if;

  v_result := public.submit_quiz_attempt(v_fx.quiz_id, v_fx.zone_id, pg_temp.answers('C-Q', 8), 300);
  if (v_result->>'isReview')::boolean is not true
     or v_result->>'energyOutcome' <> 'review'
     or (v_result->>'xpEarned')::integer <> 0
     or (v_result->>'gemsEarned')::integer <> 0
     or (v_result->>'energyUsed')::integer <> 0 then
    raise exception 'FAIL C: review should be free with 0 XP/gems: %', v_result;
  end if;
  select * into v_profile from public.user_profiles where user_id = v_fx.user_id;
  if v_profile.energy <> 1 or v_profile.xp <> 60 or v_profile.gems <> 1 or v_profile.today_study_seconds <> 60 then
    raise exception 'FAIL C: review changed profile (or credited time): %', row_to_json(v_profile);
  end if;
  select count(*) into v_ledger from public.gem_transactions where user_id = v_fx.user_id;
  if v_ledger <> 1 then
    raise exception 'FAIL C: review should not add a gem ledger row, got % rows', v_ledger;
  end if;
end $$;
\echo 'PASS below-threshold first attempt charges 1 energy; review stays free with 0 XP/gems'

-- ---------------------------------------------------------------------------
-- 3. Charging the last energy point to 0 emits energy_hit_zero.
-- ---------------------------------------------------------------------------
do $$
declare
  v_fx record;
  v_result jsonb;
  v_profile public.user_profiles%rowtype;
begin
  select * into v_fx from pg_temp.fx where name = 'D';
  perform set_config('request.jwt.claim.sub', v_fx.user_id::text, true);

  v_result := public.submit_quiz_attempt(v_fx.quiz_id, v_fx.zone_id, pg_temp.answers('D-Q', 6), 50);
  if (v_result->>'energyOutcome') <> 'charged'
     or (v_result->>'energyUsed')::integer <> 1
     or (v_result->>'xpEarned')::integer <> 60
     or (v_result->>'gemsEarned')::integer <> 1 then
    raise exception 'FAIL D: first attempt wrong: %', v_result;
  end if;
  select * into v_profile from public.user_profiles where user_id = v_fx.user_id;
  if v_profile.energy <> 0 then
    raise exception 'FAIL D: energy should hit 0, got %', v_profile.energy;
  end if;

  -- Second submit within 24h is a review and pairs with the hit-zero event.
  v_result := public.submit_quiz_attempt(v_fx.quiz_id, v_fx.zone_id, pg_temp.answers('D-Q', 7), 10);
  if (v_result->>'energyOutcome') <> 'review' or (v_result->>'isReview')::boolean is not true then
    raise exception 'FAIL D: second attempt should be a review: %', v_result;
  end if;
  -- Third submit must not emit a duplicate return.
  v_result := public.submit_quiz_attempt(v_fx.quiz_id, v_fx.zone_id, pg_temp.answers('D-Q', 8), 10);
  if (v_result->>'energyOutcome') <> 'review' then
    raise exception 'FAIL D: third attempt should be a review: %', v_result;
  end if;
end $$;
\echo 'PASS charging the last energy point to zero works without blocking follow-up reviews'

-- ---------------------------------------------------------------------------
-- 4/7/11. Zero-energy first attempt below threshold + review + protected quests.
-- ---------------------------------------------------------------------------
do $$
declare
  v_fx record;
  v_result jsonb;
  v_profile public.user_profiles%rowtype;
  v_zone public.zones%rowtype;
  v_review public.review_schedule%rowtype;
  v_quest public.daily_quests%rowtype;
  v_quest_count integer := 0;
  v_ledger integer;
  v_error text;
begin
  select * into v_fx from pg_temp.fx where name = 'E';
  perform set_config('request.jwt.claim.sub', v_fx.user_id::text, true);

  v_result := public.submit_quiz_attempt(v_fx.quiz_id, v_fx.zone_id, pg_temp.answers('E-Q', 6), 90);
  if (v_result->>'xpEarned')::integer <> 30
     or (v_result->>'gemsEarned')::integer <> 0
     or (v_result->>'energyUsed')::integer <> 0
     or v_result->>'energyOutcome' <> 'zero_energy_practice'
     or (v_result->>'isReview')::boolean is not false
     or v_result->>'zoneStatus' <> 'in_progress' then
    raise exception 'FAIL E: zero-energy 6/10 should be practice with 30 XP / 0 gems: %', v_result;
  end if;
  select * into v_profile from public.user_profiles where user_id = v_fx.user_id;
  if v_profile.energy <> 0 or v_profile.xp <> 30 or v_profile.gems <> 0
     or v_profile.today_study_seconds <> 90 or v_profile.current_streak <> 1 then
    raise exception 'FAIL E: zero-energy practice profile wrong: %', row_to_json(v_profile);
  end if;
  select * into v_zone from public.zones where id = v_fx.zone_id;
  if v_zone.mastery_score <> 60 or v_zone.status <> 'in_progress' then
    raise exception 'FAIL E: mastery not recorded: %', row_to_json(v_zone);
  end if;
  select * into v_review from public.review_schedule where user_id = v_fx.user_id and zone_id = v_fx.zone_id;
  if not found or v_review.interval_days <> 1 then
    raise exception 'FAIL E: review schedule not written';
  end if;
  select count(*) into v_ledger from public.gem_transactions where user_id = v_fx.user_id and reason in ('quiz_complete', 'perfect_score');
  if v_ledger <> 0 then
    raise exception 'FAIL E: zero-energy practice must not write a quiz gem ledger row';
  end if;

  -- Review at 0 energy: still 0 XP/gems and no extra credited time, but score
  -- >= 8 and review both advance daily quests.
  v_result := public.submit_quiz_attempt(v_fx.quiz_id, v_fx.zone_id, pg_temp.answers('E-Q', 8), 300);
  if (v_result->>'isReview')::boolean is not true
     or (v_result->>'xpEarned')::integer <> 0
     or (v_result->>'gemsEarned')::integer <> 0
     or v_result->>'energyOutcome' <> 'review' then
    raise exception 'FAIL E: zero-energy review wrong: %', v_result;
  end if;
  select * into v_profile from public.user_profiles where user_id = v_fx.user_id;
  if v_profile.xp <> 30 or v_profile.gems <> 0 or v_profile.energy <> 0 or v_profile.today_study_seconds <> 90 then
    raise exception 'FAIL E: review changed profile or credited time: %', row_to_json(v_profile);
  end if;

  -- Claim all three daily quests while at 0 energy.
  for v_quest in
    select * from public.daily_quests
    where user_id = v_fx.user_id
    order by quest_key
  loop
    v_quest_count := v_quest_count + 1;
    if v_quest.progress < v_quest.target then
      raise exception 'FAIL E: quest % not complete (progress %)', v_quest.quest_key, v_quest.progress;
    end if;
    v_result := public.claim_daily_quest(v_quest.id);
    if (v_result->>'rewardGems')::integer <> 5 then
      raise exception 'FAIL E: quest % reward wrong: %', v_quest.quest_key, v_result;
    end if;
  end loop;
  if v_quest_count <> 3 then
    raise exception 'FAIL E: expected 3 daily quests, got %', v_quest_count;
  end if;
  select * into v_profile from public.user_profiles where user_id = v_fx.user_id;
  if v_profile.gems <> 15 then
    raise exception 'FAIL E: 3 quests at 0 energy should pay 15 gems, got %', v_profile.gems;
  end if;
  select count(*) into v_ledger from public.gem_transactions where user_id = v_fx.user_id and reason = 'daily_quest';
  if v_ledger <> 3 then
    raise exception 'FAIL E: expected 3 daily_quest ledger rows, got %', v_ledger;
  end if;
  -- Duplicate claim is rejected.
  select id into v_quest.id from public.daily_quests where user_id = v_fx.user_id order by quest_key limit 1;
  v_error := null;
  begin
    perform public.claim_daily_quest(v_quest.id);
  exception when others then
    v_error := sqlerrm;
  end;
  if v_error is distinct from 'That reward was already claimed' then
    raise exception 'FAIL E: duplicate quest claim should be rejected, got %', v_error;
  end if;
end $$;
\echo 'PASS zero-energy 6/10 is practice (50% XP, 0 quiz gems) with mastery, streak, time credit and quest gems at 0 energy'

-- ---------------------------------------------------------------------------
-- 5. Zero-energy first attempt at/above threshold is a full free pass.
-- ---------------------------------------------------------------------------
do $$
declare
  v_fx record;
  v_result jsonb;
  v_profile public.user_profiles%rowtype;
  v_ledger integer;
begin
  select * into v_fx from pg_temp.fx where name = 'F';
  perform set_config('request.jwt.claim.sub', v_fx.user_id::text, true);
  v_result := public.submit_quiz_attempt(v_fx.quiz_id, v_fx.zone_id, pg_temp.answers('F-Q', 8), 120);
  if (v_result->>'xpEarned')::integer <> 80
     or (v_result->>'gemsEarned')::integer <> 1
     or (v_result->>'energyUsed')::integer <> 0
     or v_result->>'energyOutcome' <> 'free_pass'
     or (v_result->>'isReview')::boolean is not false then
    raise exception 'FAIL F: zero-energy 8/10 should be a full free pass: %', v_result;
  end if;
  select * into v_profile from public.user_profiles where user_id = v_fx.user_id;
  if v_profile.energy <> 0 or v_profile.xp <> 80 or v_profile.gems <> 1 or v_profile.today_study_seconds <> 120 then
    raise exception 'FAIL F: profile wrong: %', row_to_json(v_profile);
  end if;
  select count(*) into v_ledger from public.gem_transactions where user_id = v_fx.user_id and reason = 'quiz_complete' and amount = 1;
  if v_ledger <> 1 then
    raise exception 'FAIL F: expected quiz_complete +1 ledger row';
  end if;

  -- 6. Zero-energy perfect: full 125 XP + 5 gems, perfect_score ledger.
  select * into v_fx from pg_temp.fx where name = 'G';
  perform set_config('request.jwt.claim.sub', v_fx.user_id::text, true);
  v_result := public.submit_quiz_attempt(v_fx.quiz_id, v_fx.zone_id, pg_temp.answers('G-Q', 10), 120);
  if (v_result->>'xpEarned')::integer <> 125
     or (v_result->>'gemsEarned')::integer <> 5
     or (v_result->>'energyUsed')::integer <> 0
     or v_result->>'energyOutcome' <> 'free_pass'
     or v_result->>'zoneStatus' <> 'mastered' then
    raise exception 'FAIL G: zero-energy 10/10 should be a full free pass with 125 XP + 5 gems: %', v_result;
  end if;
  select * into v_profile from public.user_profiles where user_id = v_fx.user_id;
  if v_profile.energy <> 0 or v_profile.xp <> 125 or v_profile.gems <> 5 then
    raise exception 'FAIL G: profile wrong: %', row_to_json(v_profile);
  end if;
  select count(*) into v_ledger from public.gem_transactions where user_id = v_fx.user_id and reason = 'perfect_score' and amount = 5;
  if v_ledger <> 1 then
    raise exception 'FAIL G: expected perfect_score +5 ledger row';
  end if;
end $$;
\echo 'PASS zero-energy first attempts at >=70% get full XP/gems (including zero-energy 10/10)'

-- ---------------------------------------------------------------------------
-- 8. A failed 0/10 first attempt consumes the first attempt (second is review).
-- ---------------------------------------------------------------------------
do $$
declare
  v_fx record;
  v_result jsonb;
  v_profile public.user_profiles%rowtype;
begin
  select * into v_fx from pg_temp.fx where name = 'H';
  perform set_config('request.jwt.claim.sub', v_fx.user_id::text, true);
  v_result := public.submit_quiz_attempt(v_fx.quiz_id, v_fx.zone_id, pg_temp.answers('H-Q', 0), 20);
  if (v_result->>'xpEarned')::integer <> 0
     or (v_result->>'gemsEarned')::integer <> 1
     or (v_result->>'energyUsed')::integer <> 1
     or v_result->>'energyOutcome' <> 'charged' then
    raise exception 'FAIL H: 0/10 first attempt should charge and award 1 gem: %', v_result;
  end if;
  select * into v_profile from public.user_profiles where user_id = v_fx.user_id;
  if v_profile.energy <> 1 then
    raise exception 'FAIL H: expected energy 1, got %', v_profile.energy;
  end if;
  v_result := public.submit_quiz_attempt(v_fx.quiz_id, v_fx.zone_id, pg_temp.answers('H-Q', 9), 20);
  if (v_result->>'isReview')::boolean is not true
     or v_result->>'energyOutcome' <> 'review'
     or (v_result->>'xpEarned')::integer <> 0
     or (v_result->>'gemsEarned')::integer <> 0
     or (v_result->>'energyUsed')::integer <> 0 then
    raise exception 'FAIL H: second attempt should be a free review even with mastery 0: %', v_result;
  end if;
end $$;
\echo 'PASS a failed 0/10 first attempt is consumed; the next attempt is a review'

-- ---------------------------------------------------------------------------
-- 10. Energy threshold is independent of zones.unlock_threshold.
-- ---------------------------------------------------------------------------
do $$
declare
  v_fx record;
  v_result jsonb;
  v_profile public.user_profiles%rowtype;
  v_next_status text;
begin
  select * into v_fx from pg_temp.fx where name = 'J';
  perform set_config('request.jwt.claim.sub', v_fx.user_id::text, true);
  v_result := public.submit_quiz_attempt(v_fx.quiz_id, v_fx.zone_id, pg_temp.answers('J-Q', 6), 30);
  if v_result->>'energyOutcome' <> 'charged'
     or (v_result->>'energyUsed')::integer <> 1
     or (v_result->>'percentage')::integer <> 60
     or (v_result->>'nextZoneUnlocked')::boolean is not true then
    raise exception 'FAIL J: 60%% with unlock_threshold 50 should charge energy but unlock next zone: %', v_result;
  end if;
  select * into v_profile from public.user_profiles where user_id = v_fx.user_id;
  if v_profile.energy <> 1 then
    raise exception 'FAIL J: expected energy 1, got %', v_profile.energy;
  end if;
  select status into v_next_status from public.zones where id = v_fx.next_zone_id;
  if v_next_status <> 'available' then
    raise exception 'FAIL J: next zone should unlock at 60%% >= 50%%, got %', v_next_status;
  end if;
end $$;
\echo 'PASS zones.unlock_threshold is independent of the 70% energy free-pass threshold'

-- ---------------------------------------------------------------------------
-- 12/13. Passive refill agreement between get_quiz_access and submit.
-- ---------------------------------------------------------------------------
do $$
declare
  v_fx record;
  v_access jsonb;
  v_result jsonb;
  v_profile public.user_profiles%rowtype;
begin
  -- K: get_quiz_access heals 0 -> 1 and previews the cost briefing; submit
  -- then sees energy 1 and treats 8/10 as a free pass with full rewards.
  select * into v_fx from pg_temp.fx where name = 'K';
  perform set_config('request.jwt.claim.sub', v_fx.user_id::text, true);
  v_access := public.get_quiz_access(v_fx.zone_id);
  if (v_access->>'energy')::integer <> 1
     or (v_access->>'showOutOfEnergy')::boolean is not false
     or (v_access->>'showCostBriefing')::boolean is not true
     or v_access->>'mode' <> 'first_attempt'
     or v_access->>'nextRefillAt' is null then
    raise exception 'FAIL K: access should heal 0 -> 1 and show cost briefing: %', v_access;
  end if;
  select * into v_profile from public.user_profiles where user_id = v_fx.user_id;
  if v_profile.energy <> 1 then
    raise exception 'FAIL K: get_quiz_access should persist passive refill, got energy %', v_profile.energy;
  end if;
  v_result := public.submit_quiz_attempt(v_fx.quiz_id, v_fx.zone_id, pg_temp.answers('K-Q', 8), 40);
  if (v_result->>'energyOutcome') <> 'free_pass'
     or (v_result->>'energyUsed')::integer <> 0
     or (v_result->>'xpEarned')::integer <> 80
     or (v_result->>'gemsEarned')::integer <> 1 then
    raise exception 'FAIL K: submit after preview wrong: %', v_result;
  end if;
  select * into v_profile from public.user_profiles where user_id = v_fx.user_id;
  if v_profile.energy <> 1 then
    raise exception 'FAIL K: free pass should not spend energy, got %', v_profile.energy;
  end if;

  -- L: submit applies passive refill itself: 0 -> 1, then 6/10 charges it to 0.
  select * into v_fx from pg_temp.fx where name = 'L';
  perform set_config('request.jwt.claim.sub', v_fx.user_id::text, true);
  v_result := public.submit_quiz_attempt(v_fx.quiz_id, v_fx.zone_id, pg_temp.answers('L-Q', 6), 40);
  if (v_result->>'energyOutcome') <> 'charged'
     or (v_result->>'energyUsed')::integer <> 1
     or (v_result->>'xpEarned')::integer <> 60
     or (v_result->>'gemsEarned')::integer <> 1 then
    raise exception 'FAIL L: refill-then-charge submit wrong: %', v_result;
  end if;
  select * into v_profile from public.user_profiles where user_id = v_fx.user_id;
  if v_profile.energy <> 0 then
    raise exception 'FAIL L: energy should end at 0, got %', v_profile.energy;
  end if;
end $$;
\echo 'PASS get_quiz_access and submit apply the same passive refill and preview the same rule'

-- ---------------------------------------------------------------------------
-- 13/14. get_quiz_access previews, gem refill, and idempotent practice start.
-- ---------------------------------------------------------------------------
do $$
declare
  v_fx record;
  v_other record;
  v_access jsonb;
  v_result jsonb;
  v_error text;
begin
  select * into v_fx from pg_temp.fx where name = 'M';
  select * into v_other from pg_temp.fx where name = 'A';
  perform set_config('request.jwt.claim.sub', v_fx.user_id::text, true);

  v_access := public.get_quiz_access(v_fx.zone_id);
  if (v_access->>'isFirstAttempt')::boolean is not true
     or (v_access->>'energy')::integer <> 3
     or (v_access->>'energyMax')::integer <> 5
     or (v_access->>'freeScoreThresholdPct')::integer <> 70
     or (v_access->>'firstAttemptEnergyCost')::integer <> 1
     or (v_access->>'zeroEnergyXpMultiplier')::numeric <> 0.5
     or (v_access->>'zeroEnergyQuizGems')::integer <> 0
     or v_access->>'mode' <> 'first_attempt'
     or (v_access->>'showOutOfEnergy')::boolean is not false
     or (v_access->>'showCostBriefing')::boolean is not true
     or (v_access->'refill'->>'cost')::integer <> 40
     or (v_access->'refill'->>'usedToday')::boolean is not false
     or (v_access->'refill'->>'canAfford')::boolean is not false
     or (v_access->'refill'->>'missingGems')::integer <> 30
     or (v_access->'refill'->>'available')::boolean is not false then
    raise exception 'FAIL M: access payload wrong: %', v_access;
  end if;

  -- Non-owner and locked zone errors.
  v_error := null;
  begin
    perform public.get_quiz_access(v_other.zone_id);
  exception when others then v_error := sqlerrm;
  end;
  if v_error is distinct from 'Study zone was not found' then
    raise exception 'FAIL M: foreign zone access should fail not-found, got %', v_error;
  end if;

  v_result := public.record_practice_start(v_fx.zone_id);
  if (v_result->>'recorded')::boolean is not false or v_result->>'reason' is distinct from 'has_energy' then
    raise exception 'FAIL M: practice start with energy should be rejected: %', v_result;
  end if;

  -- N: zero energy, 50 gems: out-of-energy access, idempotent practice start,
  -- then gem refill clears the gate and marks refill used today.
  select * into v_fx from pg_temp.fx where name = 'N';
  select * into v_other from pg_temp.fx where name = 'A';
  perform set_config('request.jwt.claim.sub', v_fx.user_id::text, true);
  v_access := public.get_quiz_access(v_fx.zone_id);
  if (v_access->>'showOutOfEnergy')::boolean is not true
     or (v_access->>'showCostBriefing')::boolean is not false
     or (v_access->>'energy')::integer <> 0
     or (v_access->'refill'->>'usedToday')::boolean is not false
     or (v_access->'refill'->>'canAfford')::boolean is not true
     or (v_access->'refill'->>'available')::boolean is not true
     or (v_access->'refill'->>'missingGems')::integer <> 0 then
    raise exception 'FAIL N: zero-energy access payload wrong: %', v_access;
  end if;

  v_result := public.record_practice_start(v_fx.zone_id);
  if (v_result->>'recorded')::boolean is not true then
    raise exception 'FAIL N: first practice start should record: %', v_result;
  end if;
  v_result := public.record_practice_start(v_fx.zone_id);
  if (v_result->>'recorded')::boolean is not false or v_result->>'reason' is distinct from 'already_recorded' then
    raise exception 'FAIL N: repeated practice start should be idempotent: %', v_result;
  end if;

  v_error := null;
  begin
    perform public.record_practice_start(v_other.zone_id);
  exception when others then v_error := sqlerrm;
  end;
  if v_error is distinct from 'Study zone was not found' then
    raise exception 'FAIL N: practice start on foreign zone should fail, got %', v_error;
  end if;

  v_result := public.refill_energy_with_gems();
  if (v_result->>'energy')::integer <> 5 or (v_result->>'gems')::integer <> 10 then
    raise exception 'FAIL N: gem refill wrong: %', v_result;
  end if;
  v_access := public.get_quiz_access(v_fx.zone_id);
  if (v_access->>'showOutOfEnergy')::boolean is not false
     or (v_access->>'showCostBriefing')::boolean is not true
     or (v_access->'refill'->>'usedToday')::boolean is not true
     or (v_access->'refill'->>'canAfford')::boolean is not false
     or (v_access->'refill'->>'missingGems')::integer <> 30
     or (v_access->'refill'->>'available')::boolean is not false
     or v_access->>'nextRefillAt' is not null then
    raise exception 'FAIL N: access after gem refill wrong: %', v_access;
  end if;

  -- Locked zone rejected for its owner too.
  select * into v_fx from pg_temp.fx where name = 'A';
  perform set_config('request.jwt.claim.sub', v_fx.user_id::text, true);
  v_error := null;
  begin
    perform public.get_quiz_access(v_fx.next_zone_id);
  exception when others then v_error := sqlerrm;
  end;
  if v_error is distinct from 'This zone is still locked' then
    raise exception 'FAIL A: access on locked zone should fail locked, got %', v_error;
  end if;
end $$;
\echo 'PASS get_quiz_access previews/refill fields; record_practice_start is idempotent per user+zone+day'

-- ---------------------------------------------------------------------------
-- Review access preview + practice start not_first_attempt.
-- ---------------------------------------------------------------------------
do $$
declare
  v_fx record;
  v_access jsonb;
  v_result jsonb;
begin
  select * into v_fx from pg_temp.fx where name = 'C';
  perform set_config('request.jwt.claim.sub', v_fx.user_id::text, true);
  v_access := public.get_quiz_access(v_fx.zone_id);
  if v_access->>'mode' <> 'review'
     or (v_access->>'isFirstAttempt')::boolean is not false
     or (v_access->>'showOutOfEnergy')::boolean is not false
     or (v_access->>'showCostBriefing')::boolean is not false then
    raise exception 'FAIL C: review access flags wrong: %', v_access;
  end if;

  select * into v_fx from pg_temp.fx where name = 'D';
  perform set_config('request.jwt.claim.sub', v_fx.user_id::text, true);
  v_result := public.record_practice_start(v_fx.zone_id);
  if (v_result->>'recorded')::boolean is not false or v_result->>'reason' is distinct from 'not_first_attempt' then
    raise exception 'FAIL D: practice start after an attempt should be not_first_attempt: %', v_result;
  end if;
end $$;
\echo 'PASS review access flags and not_first_attempt practice start'

-- ---------------------------------------------------------------------------
-- 14 (day reset). Idempotency is per local day: aging the event allows a new one.
-- 15. Hit-zero self-pairing guard and 24h expiry setup.
-- ---------------------------------------------------------------------------
do $$
declare
  v_fx record;
  v_result jsonb;
begin
  select * into v_fx from pg_temp.fx where name = 'O';
  perform set_config('request.jwt.claim.sub', v_fx.user_id::text, true);
  v_result := public.record_practice_start(v_fx.zone_id);
  if (v_result->>'recorded')::boolean is not true then
    raise exception 'FAIL O: first practice start should record: %', v_result;
  end if;
  v_result := public.record_practice_start(v_fx.zone_id);
  if (v_result->>'recorded')::boolean is not false or v_result->>'reason' is distinct from 'already_recorded' then
    raise exception 'FAIL O: same-day practice start should be idempotent: %', v_result;
  end if;

  -- P: submit that itself hits zero must not emit returned_within_24h.
  select * into v_fx from pg_temp.fx where name = 'P';
  perform set_config('request.jwt.claim.sub', v_fx.user_id::text, true);
  v_result := public.submit_quiz_attempt(v_fx.quiz_id, v_fx.zone_id, pg_temp.answers('P-Q', 6), 20);
  if (v_result->>'energyOutcome') <> 'charged' then
    raise exception 'FAIL P: first attempt should charge: %', v_result;
  end if;

  -- Q: first submit hits zero; its event is aged past 24h below.
  select * into v_fx from pg_temp.fx where name = 'Q';
  perform set_config('request.jwt.claim.sub', v_fx.user_id::text, true);
  v_result := public.submit_quiz_attempt(v_fx.quiz_id, v_fx.zone_id, pg_temp.answers('Q-Q', 6), 20);
  if (v_result->>'energyOutcome') <> 'charged' then
    raise exception 'FAIL Q: first attempt should charge: %', v_result;
  end if;
end $$;

reset role;

-- Age O's practice event by one day and Q's hit-zero by 25 hours.
update public.product_events e
set created_at = now() - interval '1 day'
where e.name = 'practice_started_at_zero'
  and e.user_id = (select user_id from pg_temp.fx where name = 'O');

update public.product_events e
set created_at = now() - interval '25 hours'
where e.name = 'energy_hit_zero'
  and e.user_id = (select user_id from pg_temp.fx where name = 'Q');

set local role authenticated;

do $$
declare
  v_fx record;
  v_result jsonb;
begin
  -- O can record again on the new local day.
  select * into v_fx from pg_temp.fx where name = 'O';
  perform set_config('request.jwt.claim.sub', v_fx.user_id::text, true);
  v_result := public.record_practice_start(v_fx.zone_id);
  if (v_result->>'recorded')::boolean is not true then
    raise exception 'FAIL O: next-day practice start should record: %', v_result;
  end if;

  -- Q's review submit is after the 24h window, so no return event.
  select * into v_fx from pg_temp.fx where name = 'Q';
  perform set_config('request.jwt.claim.sub', v_fx.user_id::text, true);
  v_result := public.submit_quiz_attempt(v_fx.quiz_id, v_fx.zone_id, pg_temp.answers('Q-Q', 8), 10);
  if (v_result->>'energyOutcome') <> 'review' then
    raise exception 'FAIL Q: second attempt should be review: %', v_result;
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- 16. Score buckets across every band (R).
-- ---------------------------------------------------------------------------
do $$
declare
  v_fx record;
  v_result jsonb;
  v_score integer;
begin
  select * into v_fx from pg_temp.fx where name = 'R';
  perform set_config('request.jwt.claim.sub', v_fx.user_id::text, true);
  v_result := public.submit_quiz_attempt(v_fx.quiz_id, v_fx.zone_id, pg_temp.answers('R-Q', 10), 120);
  if (v_result->>'energyOutcome') <> 'free_pass' or (v_result->>'xpEarned')::integer <> 125 then
    raise exception 'FAIL R: first 10/10 attempt wrong: %', v_result;
  end if;
  foreach v_score in array array[4, 5, 6, 7, 8, 9] loop
    v_result := public.submit_quiz_attempt(v_fx.quiz_id, v_fx.zone_id, pg_temp.answers('R-Q', v_score), 10);
    if (v_result->>'isReview')::boolean is not true or (v_result->>'score')::integer <> v_score then
      raise exception 'FAIL R: review score % wrong: %', v_score, v_result;
    end if;
  end loop;
end $$;

reset role;

-- ---------------------------------------------------------------------------
-- 4-18. Owner checks: ledger, telemetry, idempotency counts, grants, cascade.
-- ---------------------------------------------------------------------------
do $$
declare
  v_fx record;
  v_count integer;
  v_id bigint;
  v_hit_id bigint;
  v_buckets text[];
  v_return jsonb;
  v_profile public.user_profiles%rowtype;
  v_temp_user uuid;
begin
  -- Gem ledger: no zero-amount rows anywhere; reviews/practice add no quiz gems.
  select count(*) into v_count from public.gem_transactions where amount = 0;
  if v_count <> 0 then
    raise exception 'FAIL ledger: found % zero-amount gem transactions', v_count;
  end if;

  select count(*) into v_count from public.gem_transactions
  where user_id = (select user_id from pg_temp.fx where name = 'E')
    and reason in ('quiz_complete', 'perfect_score');
  if v_count <> 0 then
    raise exception 'FAIL ledger: E zero-energy practice/review wrote % quiz gem rows', v_count;
  end if;
  select count(*) into v_count from public.gem_transactions
  where user_id = (select user_id from pg_temp.fx where name = 'C');
  if v_count <> 1 then
    raise exception 'FAIL ledger: C should have exactly one quiz gem row, got %', v_count;
  end if;

  -- A: quiz_complete +1; B: perfect_score +5; F/G zero-energy free passes pay gems.
  select count(*) into v_count from public.gem_transactions g
  join pg_temp.fx f on f.user_id = g.user_id and f.name = 'A'
  where g.reason = 'quiz_complete' and g.amount = 1;
  if v_count <> 1 then raise exception 'FAIL ledger A'; end if;
  select count(*) into v_count from public.gem_transactions g
  join pg_temp.fx f on f.user_id = g.user_id and f.name = 'B'
  where g.reason = 'perfect_score' and g.amount = 5;
  if v_count <> 1 then raise exception 'FAIL ledger B'; end if;
  select count(*) into v_count from public.gem_transactions g
  join pg_temp.fx f on f.user_id = g.user_id and f.name = 'F'
  where g.reason = 'quiz_complete' and g.amount = 1;
  if v_count <> 1 then raise exception 'FAIL ledger F'; end if;
  select count(*) into v_count from public.gem_transactions g
  join pg_temp.fx f on f.user_id = g.user_id and f.name = 'G'
  where g.reason = 'perfect_score' and g.amount = 5;
  if v_count <> 1 then raise exception 'FAIL ledger G'; end if;

  -- Telemetry: D hit zero once, returned once paired to that hit.
  select f.user_id into v_temp_user from pg_temp.fx f where f.name = 'D';
  select count(*) into v_count from public.product_events
  where user_id = v_temp_user and name = 'energy_hit_zero';
  if v_count <> 1 then raise exception 'FAIL telemetry D: expected 1 energy_hit_zero, got %', v_count; end if;
  select id into v_hit_id from public.product_events
  where user_id = v_temp_user and name = 'energy_hit_zero';
  select count(*) into v_count from public.product_events
  where user_id = v_temp_user and name = 'returned_within_24h';
  if v_count <> 1 then raise exception 'FAIL telemetry D: expected 1 returned_within_24h, got %', v_count; end if;
  select properties into v_return from public.product_events
  where user_id = v_temp_user and name = 'returned_within_24h';
  if (v_return->>'hitZeroEventId')::bigint <> v_hit_id
     or v_return->>'returnAction' <> 'quiz_submit'
     or v_return->>'energyOutcome' <> 'review'
     or (v_return->>'hoursSinceHitZero')::numeric < 0 then
    raise exception 'FAIL telemetry D: return payload wrong: %', v_return;
  end if;

  -- P: hit zero once, no self return.
  select f.user_id into v_temp_user from pg_temp.fx f where f.name = 'P';
  select count(*) into v_count from public.product_events
  where user_id = v_temp_user and name = 'energy_hit_zero';
  if v_count <> 1 then raise exception 'FAIL telemetry P: expected 1 energy_hit_zero, got %', v_count; end if;
  select count(*) into v_count from public.product_events
  where user_id = v_temp_user and name = 'returned_within_24h';
  if v_count <> 0 then raise exception 'FAIL telemetry P: hit-zero submit paired with itself'; end if;

  -- Q: aged hit-zero still exists but produced no return.
  select f.user_id into v_temp_user from pg_temp.fx f where f.name = 'Q';
  select count(*) into v_count from public.product_events
  where user_id = v_temp_user and name = 'energy_hit_zero';
  if v_count <> 1 then raise exception 'FAIL telemetry Q: expected 1 energy_hit_zero, got %', v_count; end if;
  select count(*) into v_count from public.product_events
  where user_id = v_temp_user and name = 'returned_within_24h';
  if v_count <> 0 then raise exception 'FAIL telemetry Q: 25h-old hit-zero should not pair'; end if;

  -- L: passive refill 0 -> 1 then charge to 0 emits energy_hit_zero with before=1.
  select f.user_id into v_temp_user from pg_temp.fx f where f.name = 'L';
  select properties into v_return from public.product_events
  where user_id = v_temp_user and name = 'energy_hit_zero';
  if v_return is null
     or (v_return->>'energyBefore')::integer <> 1
     or (v_return->>'energyAfter')::integer <> 0 then
    raise exception 'FAIL telemetry L: expected energy_hit_zero 1 -> 0, got %', v_return;
  end if;

  -- Charging at positive energy but not to zero (C: 2 -> 1, H: 2 -> 1, J: 2 -> 1)
  -- must not emit energy_hit_zero; free pass and practice never emit it.
  select count(*) into v_count from public.product_events e
  join pg_temp.fx f on f.user_id = e.user_id
  where e.name = 'energy_hit_zero'
    and f.name in ('A', 'B', 'C', 'E', 'F', 'G', 'H', 'J', 'K', 'M', 'N', 'R');
  if v_count <> 0 then
    raise exception 'FAIL telemetry: unexpected energy_hit_zero rows: %', v_count;
  end if;

  -- Practice starts: N one, O two (two local days), no rows for M/D/others.
  select count(*) into v_count from public.product_events e
  join pg_temp.fx f on f.user_id = e.user_id
  where e.name = 'practice_started_at_zero' and f.name = 'N';
  if v_count <> 1 then raise exception 'FAIL practice O/N: N expected 1, got %', v_count; end if;
  select count(*) into v_count from public.product_events e
  join pg_temp.fx f on f.user_id = e.user_id
  where e.name = 'practice_started_at_zero' and f.name = 'O';
  if v_count <> 2 then raise exception 'FAIL practice O/N: O expected 2 across two days, got %', v_count; end if;
  select count(*) into v_count from public.product_events e
  join pg_temp.fx f on f.user_id = e.user_id
  where e.name = 'practice_started_at_zero' and f.name not in ('N', 'O');
  if v_count <> 0 then raise exception 'FAIL practice O/N: unexpected practice_started_at_zero rows: %', v_count; end if;

  -- R score buckets in call order.
  select array_agg(e.properties->>'bucket' order by e.id)
  into v_buckets
  from public.product_events e
  join pg_temp.fx f on f.user_id = e.user_id and f.name = 'R'
  where e.name = 'quiz_score_bucket';
  if v_buckets is distinct from array['100', '0-49', '50-69', '50-69', '70-79', '80-99', '80-99'] then
    raise exception 'FAIL buckets: got %', v_buckets;
  end if;

  -- Every submit emits one quiz_score_bucket (7 for R); bucket event properties.
  select count(*) into v_count from public.product_events e
  join pg_temp.fx f on f.user_id = e.user_id and f.name = 'R'
  where e.name = 'quiz_score_bucket'
    and (e.properties->>'isFirstAttempt') is not null
    and (e.properties->>'energyOutcome') is not null
    and (e.properties->>'attemptId') is not null;
  if v_count <> 7 then raise exception 'FAIL buckets properties count %', v_count; end if;

  -- Profile sanity for F and G (free passes do not spend energy).
  select * into v_profile from public.user_profiles where user_id = (select user_id from pg_temp.fx where name = 'F');
  if v_profile.energy <> 0 or v_profile.xp <> 80 or v_profile.gems <> 1 then
    raise exception 'FAIL F final profile: %', row_to_json(v_profile);
  end if;
  select * into v_profile from public.user_profiles where user_id = (select user_id from pg_temp.fx where name = 'G');
  if v_profile.energy <> 0 or v_profile.xp <> 125 or v_profile.gems <> 5 then
    raise exception 'FAIL G final profile: %', row_to_json(v_profile);
  end if;

  -- Grants / RLS.
  if has_table_privilege('authenticated', 'public.product_events', 'select')
     or has_table_privilege('anon', 'public.product_events', 'select') then
    raise exception 'FAIL grants: product_events table should not be readable by browser roles';
  end if;
  if not has_function_privilege('authenticated', 'public.get_quiz_access(uuid)', 'execute')
     or has_function_privilege('anon', 'public.get_quiz_access(uuid)', 'execute') then
    raise exception 'FAIL grants: get_quiz_access execute privileges wrong';
  end if;
  if not has_function_privilege('authenticated', 'public.record_practice_start(uuid)', 'execute')
     or has_function_privilege('anon', 'public.record_practice_start(uuid)', 'execute') then
    raise exception 'FAIL grants: record_practice_start execute privileges wrong';
  end if;
  if not (select relrowsecurity from pg_class where oid = 'public.product_events'::regclass) then
    raise exception 'FAIL RLS: product_events missing row level security';
  end if;

  -- Deleting a user cascades product events.
  v_temp_user := gen_random_uuid();
  insert into public.users (id, email, full_name) values (v_temp_user, 'cascade@memorisle.test', 'Cascade');
  insert into public.product_events (user_id, name, properties)
  values (v_temp_user, 'quiz_score_bucket', '{"temporary":true}'::jsonb);
  delete from public.users where id = v_temp_user;
  select count(*) into v_count from public.product_events where user_id = v_temp_user;
  if v_count <> 0 then raise exception 'FAIL cascade: product_events survived user deletion'; end if;
end $$;

reset role;

do $$
begin
  if exists (
    select 1
    from pg_constraint
    where conrelid = 'public.gem_transactions'::regclass
      and conname = 'gem_transactions_reason_check'
  ) is not true then
    raise exception 'FAIL: gem_transactions_reason_check missing';
  end if;
  if (select count(*) from pg_constraint
      where conrelid = 'public.product_events'::regclass
        and conname = 'product_events_name_check') <> 1 then
    raise exception 'FAIL: product_events_name_check missing';
  end if;
end $$;
\echo 'PASS ledger, telemetry, idempotency counts, grants/RLS and user-delete cascade'

rollback;
