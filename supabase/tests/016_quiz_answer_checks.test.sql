-- 016_quiz_answer_checks.test.sql
--
-- PostgreSQL function tests for migration 016:
--   * repeat calls return the recorded first answer unchanged
--   * probing all four options cannot change the result
--   * submit_quiz_attempt scores recorded first answers and falls back to
--     submitted answers only for questions never checked
--   * review / practice rewards, energy, XP and gem amounts are unchanged
--   * someone else's attempt is rejected by the RPC and hidden by RLS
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
      'explanation', case when i = 0 then 'Why q1 works.' else '' end,
      'difficulty', 'remember'
    )
    order by i
  )
  from generate_series(0, 9) as g(i);
$$;

create function pg_temp.answers(p_prefix text, p_correct boolean)
returns jsonb
language sql
immutable
as $$
  select jsonb_agg(
    jsonb_build_object(
      'questionIndex', i,
      'selectedOption', case
        when p_correct then pg_temp.correct_text(p_prefix, i)
        else pg_temp.wrong_text(p_prefix, i)
      end
    )
    order by i
  )
  from generate_series(0, 9) as g(i);
$$;

-- ---------------------------------------------------------------------------
-- Seed: users, profiles, islands, zones and quizzes
-- ---------------------------------------------------------------------------

insert into public.users (id, email, full_name) values
  ('aaaaaaaa-0000-4000-8000-000000000001', 'learner-a@memorisle.test', 'Learner A'),
  ('bbbbbbbb-0000-4000-8000-000000000002', 'learner-b@memorisle.test', 'Learner B'),
  ('cccccccc-0000-4000-8000-000000000003', 'learner-c@memorisle.test', 'Learner C');

insert into public.user_profiles (user_id) values
  ('aaaaaaaa-0000-4000-8000-000000000001'),
  ('bbbbbbbb-0000-4000-8000-000000000002'),
  ('cccccccc-0000-4000-8000-000000000003');

insert into public.islands (id, user_id, title, file_type, text_reviewed) values
  ('aaaaaaaa-0000-4000-8000-000000000101', 'aaaaaaaa-0000-4000-8000-000000000001', 'A island', 'pdf', true),
  ('bbbbbbbb-0000-4000-8000-000000000101', 'bbbbbbbb-0000-4000-8000-000000000002', 'B island', 'pdf', true),
  ('cccccccc-0000-4000-8000-000000000101', 'cccccccc-0000-4000-8000-000000000003', 'C island', 'pdf', true);

insert into public.zones (id, island_id, zone_order, title, chunk_text, status) values
  ('aaaaaaaa-0000-4000-8000-000000000201', 'aaaaaaaa-0000-4000-8000-000000000101', 1, 'A zone 1', 'notes', 'available'),
  ('aaaaaaaa-0000-4000-8000-000000000202', 'aaaaaaaa-0000-4000-8000-000000000101', 2, 'A zone 2', 'notes', 'locked'),
  ('bbbbbbbb-0000-4000-8000-000000000201', 'bbbbbbbb-0000-4000-8000-000000000101', 1, 'B zone 1', 'notes', 'available'),
  ('cccccccc-0000-4000-8000-000000000201', 'cccccccc-0000-4000-8000-000000000101', 1, 'C zone 1', 'notes', 'available');

insert into public.quizzes (id, zone_id, user_id, questions, created_at) values
  ('aaaaaaaa-0000-4000-8000-000000000301', 'aaaaaaaa-0000-4000-8000-000000000201', 'aaaaaaaa-0000-4000-8000-000000000001', pg_temp.questions('A1'), now()),
  ('aaaaaaaa-0000-4000-8000-000000000302', 'aaaaaaaa-0000-4000-8000-000000000201', 'aaaaaaaa-0000-4000-8000-000000000001', pg_temp.questions('A1R'), now() + interval '1 minute'),
  ('bbbbbbbb-0000-4000-8000-000000000301', 'bbbbbbbb-0000-4000-8000-000000000201', 'bbbbbbbb-0000-4000-8000-000000000002', pg_temp.questions('B1'), now()),
  ('cccccccc-0000-4000-8000-000000000301', 'cccccccc-0000-4000-8000-000000000201', 'cccccccc-0000-4000-8000-000000000003', pg_temp.questions('C1'), now());

-- ---------------------------------------------------------------------------
-- 1. get_zone_quiz still strips the answer key and explanation
-- ---------------------------------------------------------------------------

set local role authenticated;
set local request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000001';

do $$
declare
  v_payload jsonb := public.get_zone_quiz('aaaaaaaa-0000-4000-8000-000000000201');
begin
  if v_payload->>'id' <> 'aaaaaaaa-0000-4000-8000-000000000302' then
    raise exception 'FAIL: get_zone_quiz should return the newest quiz, got %', v_payload->>'id';
  end if;
  if jsonb_array_length(v_payload->'questions') <> 10 then
    raise exception 'FAIL: get_zone_quiz should return 10 questions';
  end if;
  if exists (
    select 1
    from jsonb_array_elements(v_payload->'questions') as q
    where q ? 'correctOption' or q ? 'explanation' or q ? 'correctAnswer'
  ) then
    raise exception 'FAIL: get_zone_quiz exposed the answer key or explanation';
  end if;
end $$;
\echo 'PASS get_zone_quiz strips correctOption and explanation'

-- ---------------------------------------------------------------------------
-- 2. Repeat calls and probing all options (first answer wins)
-- ---------------------------------------------------------------------------

do $$
declare
  v_first jsonb;
  v_repeat jsonb;
  v_probe jsonb;
  v_index integer;
  v_recorded text;
begin
  -- First answer wrong; every later call (including the correct option)
  -- must return the same recorded result.
  v_first := public.check_quiz_answer(
    'aaaaaaaa-0000-4000-8000-000000000301', 0, pg_temp.wrong_text('A1', 0)
  );
  if (v_first->>'isCorrect')::boolean is not false then
    raise exception 'FAIL: first wrong answer should be recorded as incorrect, got %', v_first;
  end if;
  if v_first->>'correctText' <> pg_temp.correct_text('A1', 0) then
    raise exception 'FAIL: correctText mismatch: %', v_first;
  end if;
  if v_first->>'explanation' <> 'Why q1 works.' then
    raise exception 'FAIL: explanation mismatch: %', v_first;
  end if;

  v_repeat := public.check_quiz_answer(
    'aaaaaaaa-0000-4000-8000-000000000301', 0, pg_temp.correct_text('A1', 0)
  );
  if v_repeat <> v_first then
    raise exception 'FAIL: repeat call changed the recorded result: % vs %', v_repeat, v_first;
  end if;

  -- Probing all four options for question 1 (index 1): the first wrong option
  -- stays recorded and every probe returns that same wrong result.
  v_probe := public.check_quiz_answer(
    'aaaaaaaa-0000-4000-8000-000000000301', 1, 'A1 q2 A'
  );
  if (v_probe->>'isCorrect')::boolean is not false then
    raise exception 'FAIL: first probe should be wrong, got %', v_probe;
  end if;
  for v_index in 0..3 loop
    v_repeat := public.check_quiz_answer(
      'aaaaaaaa-0000-4000-8000-000000000301',
      1,
      'A1 q2 ' || substr('ABCD', v_index + 1, 1)
    );
    if v_repeat <> v_probe then
      raise exception 'FAIL: probing option % changed the result: % vs %', v_index, v_repeat, v_probe;
    end if;
  end loop;

  -- First answer correct: probing wrong options afterwards stays correct.
  v_first := public.check_quiz_answer(
    'aaaaaaaa-0000-4000-8000-000000000301', 2, pg_temp.correct_text('A1', 2)
  );
  if (v_first->>'isCorrect')::boolean is not true then
    raise exception 'FAIL: first correct answer should be recorded as correct, got %', v_first;
  end if;
  if v_first ? 'explanation' then
    raise exception 'FAIL: empty explanation should be omitted from the payload: %', v_first;
  end if;
  for v_index in 0..3 loop
    v_repeat := public.check_quiz_answer(
      'aaaaaaaa-0000-4000-8000-000000000301',
      2,
      'A1 q3 ' || substr('ABCD', v_index + 1, 1)
    );
    if v_repeat <> v_first then
      raise exception 'FAIL: probing after a correct first answer changed the result: % vs %', v_repeat, v_first;
    end if;
  end loop;

  -- The table holds exactly one row per checked question: the first choice.
  if (select count(*) from public.quiz_answer_checks
      where quiz_id = 'aaaaaaaa-0000-4000-8000-000000000301') <> 3 then
    raise exception 'FAIL: expected 3 recorded checks, found %',
      (select count(*) from public.quiz_answer_checks
       where quiz_id = 'aaaaaaaa-0000-4000-8000-000000000301');
  end if;

  select selected_option into v_recorded
  from public.quiz_answer_checks
  where quiz_id = 'aaaaaaaa-0000-4000-8000-000000000301'
    and question_index = 0
    and user_id = 'aaaaaaaa-0000-4000-8000-000000000001';
  if v_recorded <> pg_temp.wrong_text('A1', 0) then
    raise exception 'FAIL: recorded option was overwritten: %', v_recorded;
  end if;
end $$;
\echo 'PASS repeat calls and probing all options keep the first recorded result'

-- ---------------------------------------------------------------------------
-- 3. Submit consistency: recorded first answers beat the submitted answers
-- ---------------------------------------------------------------------------

do $$
declare
  v_result jsonb;
  v_profile public.user_profiles%rowtype;
  v_attempt public.quiz_attempts%rowtype;
begin
  -- Checks so far: q0 wrong, q1 wrong, q2 right. Submit every question with
  -- the CORRECT option; only q3..q9 are unchecked and may use the submitted
  -- answer, so the score must be 8/10 (80%), not 10/10.
  v_result := public.submit_quiz_attempt(
    'aaaaaaaa-0000-4000-8000-000000000301',
    'aaaaaaaa-0000-4000-8000-000000000201',
    pg_temp.answers('A1', true),
    42
  );

  if (v_result->>'score')::integer <> 8 then
    raise exception 'FAIL: submit should score recorded checks, expected 8 got %', v_result->>'score';
  end if;
  if (v_result->>'percentage')::integer <> 80 then
    raise exception 'FAIL: expected 80%%, got %', v_result->>'percentage';
  end if;
  if (v_result->>'xpEarned')::integer <> 80 then
    raise exception 'FAIL: 8/10 first attempt should earn 80 XP, got %', v_result->>'xpEarned';
  end if;
  if (v_result->>'gemsEarned')::integer <> 1 then
    raise exception 'FAIL: 8/10 first attempt should earn 1 gem, got %', v_result->>'gemsEarned';
  end if;
  if (v_result->>'energyUsed')::integer <> 0
     or v_result->>'energyOutcome' <> 'free_pass' then
    raise exception 'FAIL: 8/10 first attempt should be a free pass, got %', v_result;
  end if;
  if (v_result->>'isReview')::boolean is not false then
    raise exception 'FAIL: first attempt should not be a review';
  end if;
  if (v_result->'review'->0->>'isCorrect')::boolean is not false
     or (v_result->'review'->1->>'isCorrect')::boolean is not false
     or (v_result->'review'->2->>'isCorrect')::boolean is not true
     or (v_result->'review'->3->>'isCorrect')::boolean is not true then
    raise exception 'FAIL: review payload does not match recorded answers: %', v_result->'review';
  end if;
  if (v_result->'review'->0->>'correctText') <> pg_temp.correct_text('A1', 0) then
    raise exception 'FAIL: review correctText mismatch';
  end if;
  if (v_result->'review'->3->>'explanation') <> '' then
    raise exception 'FAIL: review explanation should be preserved';
  end if;

  select * into v_profile from public.user_profiles
  where user_id = 'aaaaaaaa-0000-4000-8000-000000000001';
  if v_profile.xp <> 80 or v_profile.gems <> 1 or v_profile.energy <> 5 then
    raise exception 'FAIL: profile totals wrong: xp=% gems=% energy=%', v_profile.xp, v_profile.gems, v_profile.energy;
  end if;

  select * into v_attempt from public.quiz_attempts
  where id = (v_result->>'attemptId')::uuid;
  if v_attempt.score <> 8 or v_attempt.xp_earned <> 80 or v_attempt.gems_earned <> 1
     or v_attempt.energy_used <> 0 then
    raise exception 'FAIL: attempt row mismatch: %', row_to_json(v_attempt);
  end if;

  -- The submit cleared the recorded checks, so trying the same quiz again
  -- starts a fresh in-progress attempt.
  if exists (
    select 1 from public.quiz_answer_checks
    where quiz_id = 'aaaaaaaa-0000-4000-8000-000000000301'
  ) then
    raise exception 'FAIL: submit did not clear the recorded checks';
  end if;

  v_result := public.check_quiz_answer(
    'aaaaaaaa-0000-4000-8000-000000000301', 0, pg_temp.correct_text('A1', 0)
  );
  if (v_result->>'isCorrect')::boolean is not true then
    raise exception 'FAIL: a fresh attempt after submit should record a new first answer, got %', v_result;
  end if;
end $$;
\echo 'PASS submit scores recorded first answers, awards unchanged rewards and clears checks'

-- Practice / review on the same zone with a fresh quiz: one checked-correct
-- answer plus nine unchecked wrong submitted answers scores 1, costs nothing
-- and pays no XP or gems; a second unchecked submission falls back to the
-- submitted answers and still pays nothing.
do $$
declare
  v_result jsonb;
  v_profile public.user_profiles%rowtype;
begin
  perform public.check_quiz_answer(
    'aaaaaaaa-0000-4000-8000-000000000302', 0, pg_temp.correct_text('A1R', 0)
  );
  v_result := public.submit_quiz_attempt(
    'aaaaaaaa-0000-4000-8000-000000000302',
    'aaaaaaaa-0000-4000-8000-000000000201',
    pg_temp.answers('A1R', false),
    300
  );
  if (v_result->>'score')::integer <> 1 then
    raise exception 'FAIL: practice attempt should score the one recorded correct answer, got %', v_result->>'score';
  end if;
  if (v_result->>'isReview')::boolean is not true then
    raise exception 'FAIL: repeat attempt on the zone should be a review';
  end if;
  if (v_result->>'xpEarned')::integer <> 0 or (v_result->>'gemsEarned')::integer <> 0 then
    raise exception 'FAIL: review/practice must not award XP or gems, got %', v_result;
  end if;
  if (v_result->>'energyUsed')::integer <> 0 then
    raise exception 'FAIL: review/practice must not cost energy, got %', v_result->>'energyUsed';
  end if;
  select * into v_profile from public.user_profiles
  where user_id = 'aaaaaaaa-0000-4000-8000-000000000001';
  if v_profile.xp <> 80 or v_profile.gems <> 1 or v_profile.energy <> 5 then
    raise exception 'FAIL: practice changed profile totals: xp=% gems=% energy=%', v_profile.xp, v_profile.gems, v_profile.energy;
  end if;

  v_result := public.submit_quiz_attempt(
    'aaaaaaaa-0000-4000-8000-000000000302',
    'aaaaaaaa-0000-4000-8000-000000000201',
    pg_temp.answers('A1R', true),
    300
  );
  if (v_result->>'score')::integer <> 10 or (v_result->>'percentage')::integer <> 100 then
    raise exception 'FAIL: unchecked fallback should score the submitted answers, got %', v_result;
  end if;
  if (v_result->>'isReview')::boolean is not true
     or (v_result->>'xpEarned')::integer <> 0
     or (v_result->>'gemsEarned')::integer <> 0
     or (v_result->>'energyUsed')::integer <> 0 then
    raise exception 'FAIL: review/practice rewards changed: %', v_result;
  end if;
end $$;
\echo 'PASS review and practice keep their existing zero-cost, zero-reward behaviour'

-- Perfect first attempt on user C still earns the unchanged 125 XP + 5 gems,
-- costs 0 energy and reports a free pass.
do $$
declare
  v_result jsonb;
begin
  perform set_config('request.jwt.claim.sub', 'cccccccc-0000-4000-8000-000000000003', true);
  v_result := public.submit_quiz_attempt(
    'cccccccc-0000-4000-8000-000000000301',
    'cccccccc-0000-4000-8000-000000000201',
    pg_temp.answers('C1', true),
    120
  );
  if (v_result->>'score')::integer <> 10
     or (v_result->>'xpEarned')::integer <> 125
     or (v_result->>'gemsEarned')::integer <> 5
     or (v_result->>'energyUsed')::integer <> 0
     or v_result->>'energyOutcome' <> 'free_pass' then
    raise exception 'FAIL: perfect first attempt rewards changed: %', v_result;
  end if;
end $$;
\echo 'PASS perfect first attempt keeps 125 XP, 5 gems and 0 energy (free pass)'

-- ---------------------------------------------------------------------------
-- 4. Someone else's attempt: RPC ownership checks + RLS on the table
-- ---------------------------------------------------------------------------

-- Leave an in-progress check on user A's quiz that user B must not see.
do $$
declare
  v_result jsonb;
begin
  perform set_config('request.jwt.claim.sub', 'aaaaaaaa-0000-4000-8000-000000000001', true);
  v_result := public.check_quiz_answer(
    'aaaaaaaa-0000-4000-8000-000000000301', 4, pg_temp.wrong_text('A1', 4)
  );
  if (v_result->>'correctText') <> pg_temp.correct_text('A1', 4) then
    raise exception 'FAIL: setup check for user A failed: %', v_result;
  end if;
end $$;

do $$
declare
  v_error text;
begin
  perform set_config('request.jwt.claim.sub', 'bbbbbbbb-0000-4000-8000-000000000002', true);

  -- RLS: B only sees their own answer checks (none yet).
  if (select count(*) from public.quiz_answer_checks) <> 0 then
    raise exception 'FAIL: RLS exposed another user''s recorded checks';
  end if;

  -- Direct writes are not granted to authenticated users.
  begin
    insert into public.quiz_answer_checks (user_id, quiz_id, question_index, selected_option)
    values (
      'bbbbbbbb-0000-4000-8000-000000000002',
      'aaaaaaaa-0000-4000-8000-000000000301',
      6,
      'A1 q7 A'
    );
    raise exception 'FAIL: direct insert into quiz_answer_checks succeeded';
  exception
    when insufficient_privilege then null;
  end;

  begin
    update public.quiz_answer_checks set selected_option = 'tampered';
    raise exception 'FAIL: direct update on quiz_answer_checks succeeded';
  exception
    when insufficient_privilege then null;
  end;

  begin
    delete from public.quiz_answer_checks;
    raise exception 'FAIL: direct delete on quiz_answer_checks succeeded';
  exception
    when insufficient_privilege then null;
  end;

  -- RPC: checking another user's quiz is rejected, whether or not A already
  -- checked that question.
  begin
    perform public.check_quiz_answer(
      'aaaaaaaa-0000-4000-8000-000000000301', 5, pg_temp.correct_text('A1', 5)
    );
    raise exception 'FAIL: user B checked an unchecked question on user A''s quiz';
  exception
    when others then
      v_error := sqlerrm;
      if v_error not like '%Quiz was not found%' then
        raise exception 'FAIL: unexpected error checking someone else''s quiz: %', v_error;
      end if;
  end;

  begin
    perform public.check_quiz_answer(
      'aaaaaaaa-0000-4000-8000-000000000301', 4, pg_temp.correct_text('A1', 4)
    );
    raise exception 'FAIL: user B probed an already-checked question on user A''s quiz';
  exception
    when others then
      v_error := sqlerrm;
      if v_error not like '%Quiz was not found%' then
        raise exception 'FAIL: unexpected error probing someone else''s quiz: %', v_error;
      end if;
  end;

  -- RPC: submitting another user's quiz is rejected too.
  begin
    perform public.submit_quiz_attempt(
      'aaaaaaaa-0000-4000-8000-000000000301',
      'aaaaaaaa-0000-4000-8000-000000000201',
      pg_temp.answers('A1', true),
      10
    );
    raise exception 'FAIL: user B submitted user A''s quiz';
  exception
    when others then
      v_error := sqlerrm;
      if v_error not like '%Quiz was not found%' then
        raise exception 'FAIL: unexpected error submitting someone else''s quiz: %', v_error;
      end if;
  end;

  -- RPC: reading another user's zone quiz is rejected too.
  begin
    perform public.get_zone_quiz('aaaaaaaa-0000-4000-8000-000000000201');
    raise exception 'FAIL: user B read user A''s zone quiz';
  exception
    when others then
      v_error := sqlerrm;
      if v_error not like '%Study zone was not found%' then
        raise exception 'FAIL: unexpected error reading someone else''s zone quiz: %', v_error;
      end if;
  end;

  -- B's own quiz still works, and B only sees B's recorded row.
  perform public.check_quiz_answer(
    'bbbbbbbb-0000-4000-8000-000000000301', 0, pg_temp.correct_text('B1', 0)
  );
  if (select count(*) from public.quiz_answer_checks) <> 1 then
    raise exception 'FAIL: user B should see exactly their own recorded check';
  end if;
  if (select count(*) from public.quiz_answer_checks
      where user_id <> 'bbbbbbbb-0000-4000-8000-000000000002') <> 0 then
    raise exception 'FAIL: RLS showed a row owned by another user';
  end if;

  -- User A sees only A's rows, never B's.
  perform set_config('request.jwt.claim.sub', 'aaaaaaaa-0000-4000-8000-000000000001', true);
  if (select count(*) from public.quiz_answer_checks
      where user_id = 'bbbbbbbb-0000-4000-8000-000000000002') <> 0 then
    raise exception 'FAIL: user A can see user B''s recorded check';
  end if;
  if (select count(*) from public.quiz_answer_checks
      where quiz_id = 'aaaaaaaa-0000-4000-8000-000000000301') <> 2 then
    raise exception 'FAIL: user A should still see their own recorded checks (fresh Q0 + in-progress Q4)';
  end if;
end $$;
\echo 'PASS someone else''s attempt is rejected by the RPC and hidden by RLS'

-- ---------------------------------------------------------------------------
-- 5. Syntax / edge validation
-- ---------------------------------------------------------------------------

do $$
declare
  v_error text;
begin
  perform set_config('request.jwt.claim.sub', 'aaaaaaaa-0000-4000-8000-000000000001', true);

  begin
    perform public.check_quiz_answer(null, 0, 'A1 q1 A');
    raise exception 'FAIL: null quiz id was accepted';
  exception when others then
    v_error := sqlerrm;
    if v_error not like '%Quiz question was not found%' then
      raise exception 'FAIL: unexpected null quiz error: %', v_error;
    end if;
  end;

  begin
    perform public.check_quiz_answer('aaaaaaaa-0000-4000-8000-000000000301', 10, 'A1 q1 A');
    raise exception 'FAIL: out-of-range question index was accepted';
  exception when others then
    v_error := sqlerrm;
    if v_error not like '%Quiz question was not found%' then
      raise exception 'FAIL: unexpected index error: %', v_error;
    end if;
  end;

  begin
    perform public.check_quiz_answer('aaaaaaaa-0000-4000-8000-000000000301', 5, '   ');
    raise exception 'FAIL: blank selected option was accepted';
  exception when others then
    v_error := sqlerrm;
    if v_error not like '%A selected option is required%' then
      raise exception 'FAIL: unexpected blank option error: %', v_error;
    end if;
  end;

  execute 'reset role';
  perform set_config('request.jwt.claim.sub', '', true);
  begin
    perform public.check_quiz_answer('aaaaaaaa-0000-4000-8000-000000000301', 5, 'A1 q6 A');
    raise exception 'FAIL: unauthenticated call was accepted';
  exception when others then
    v_error := sqlerrm;
    if v_error not like '%Authentication is required%' then
      raise exception 'FAIL: unexpected unauthenticated error: %', v_error;
    end if;
  end;
end $$;
\echo 'PASS check_quiz_answer validates input and requires authentication'

-- Keep the database clean: the whole test file is one rolled-back transaction.
rollback;
