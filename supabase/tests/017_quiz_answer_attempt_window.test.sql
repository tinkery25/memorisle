-- 017_quiz_answer_attempt_window.test.sql
--
-- Postgres function tests for migration 017's six-hour attempt window:
--   * a row older than 6 hours is expired: check_quiz_answer deletes it for
--     that (user, quiz) before recording a fresh answer, and submit_quiz_attempt
--     ignores it (falls back to the submitted answer);
--   * a fresh row still locks the first answer, including through submit;
--   * submit clears both fresh and expired recorded rows for the quiz.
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

create function pg_temp.answers(p_prefix text, p_wrong_index integer)
returns jsonb
language sql
immutable
as $$
  select jsonb_agg(
    jsonb_build_object(
      'questionIndex', i,
      'selectedOption', case
        when i = p_wrong_index then pg_temp.wrong_text(p_prefix, i)
        else pg_temp.correct_text(p_prefix, i)
      end
    )
    order by i
  )
  from generate_series(0, 9) as g(i);
$$;

-- ---------------------------------------------------------------------------
-- Seed
-- ---------------------------------------------------------------------------

insert into public.users (id, email, full_name) values
  ('dddddddd-0000-4000-8000-000000000004', 'learner-d@memorisle.test', 'Learner D');

insert into public.user_profiles (user_id) values
  ('dddddddd-0000-4000-8000-000000000004');

insert into public.islands (id, user_id, title, file_type, text_reviewed) values
  ('dddddddd-0000-4000-8000-000000000101', 'dddddddd-0000-4000-8000-000000000004', 'D island', 'pdf', true);

insert into public.zones (id, island_id, zone_order, title, chunk_text, status) values
  ('dddddddd-0000-4000-8000-000000000201', 'dddddddd-0000-4000-8000-000000000101', 1, 'D zone 1', 'notes', 'available');

insert into public.quizzes (id, zone_id, user_id, questions, created_at) values
  ('dddddddd-0000-4000-8000-000000000301', 'dddddddd-0000-4000-8000-000000000201', 'dddddddd-0000-4000-8000-000000000004', pg_temp.questions('W1'), now());

-- Expired rows on q0 and q5 plus a fresh row on q6.
insert into public.quiz_answer_checks (user_id, quiz_id, question_index, selected_option, checked_at) values
  ('dddddddd-0000-4000-8000-000000000004', 'dddddddd-0000-4000-8000-000000000301', 0, pg_temp.wrong_text('W1', 0), now() - interval '7 hours'),
  ('dddddddd-0000-4000-8000-000000000004', 'dddddddd-0000-4000-8000-000000000301', 5, pg_temp.correct_text('W1', 5), now() - interval '7 hours'),
  ('dddddddd-0000-4000-8000-000000000004', 'dddddddd-0000-4000-8000-000000000301', 6, pg_temp.correct_text('W1', 6), now());

set local role authenticated;
set local request.jwt.claim.sub = 'dddddddd-0000-4000-8000-000000000004';

-- ---------------------------------------------------------------------------
-- 1. check_quiz_answer deletes expired rows for that (user, quiz) before recording
-- ---------------------------------------------------------------------------

do $$
declare
  v_result jsonb;
  v_selected text;
  v_count integer;
begin
  -- q0 has an expired wrong row. Checking the correct option now must record a
  -- fresh correct answer instead of returning the stale wrong result.
  v_result := public.check_quiz_answer(
    'dddddddd-0000-4000-8000-000000000301', 0, pg_temp.correct_text('W1', 0)
  );
  if (v_result->>'isCorrect')::boolean is not true then
    raise exception 'FAIL: expired row locked q0; expected correct, got %', v_result;
  end if;

  -- Expired rows for this (user, quiz) were swept: q5 is gone, q0 and the
  -- untouched fresh q6 remain.
  if exists (
    select 1 from public.quiz_answer_checks
    where quiz_id = 'dddddddd-0000-4000-8000-000000000301'
      and question_index = 5
  ) then
    raise exception 'FAIL: check_quiz_answer did not delete the expired row for q5';
  end if;

  select count(*) into v_count
  from public.quiz_answer_checks
  where quiz_id = 'dddddddd-0000-4000-8000-000000000301';
  if v_count <> 2 then
    raise exception 'FAIL: expected q0 fresh + q6 fresh after sweep, found % rows', v_count;
  end if;

  select selected_option into v_selected
  from public.quiz_answer_checks
  where quiz_id = 'dddddddd-0000-4000-8000-000000000301'
    and question_index = 0;
  if v_selected <> pg_temp.correct_text('W1', 0) then
    raise exception 'FAIL: q0 recorded option was not refreshed: %', v_selected;
  end if;

  if exists (
    select 1 from public.quiz_answer_checks
    where quiz_id = 'dddddddd-0000-4000-8000-000000000301'
      and question_index = 0
      and checked_at < now() - interval '6 hours'
  ) then
    raise exception 'FAIL: q0 recorded row is still expired';
  end if;

  select selected_option into v_selected
  from public.quiz_answer_checks
  where quiz_id = 'dddddddd-0000-4000-8000-000000000301'
    and question_index = 6;
  if v_selected <> pg_temp.correct_text('W1', 6) then
    raise exception 'FAIL: the fresh q6 row was altered by the expired-row sweep';
  end if;
end $$;
\echo 'PASS a row older than 6h is ignored by check_quiz_answer (deleted for that user+quiz before recording)'

-- ---------------------------------------------------------------------------
-- 2. A fresh row still locks the first answer
-- ---------------------------------------------------------------------------

do $$
declare
  v_first jsonb;
  v_repeat jsonb;
  v_selected text;
begin
  v_first := public.check_quiz_answer(
    'dddddddd-0000-4000-8000-000000000301', 1, pg_temp.wrong_text('W1', 1)
  );
  if (v_first->>'isCorrect')::boolean is not false then
    raise exception 'FAIL: first wrong answer should be recorded as incorrect, got %', v_first;
  end if;

  v_repeat := public.check_quiz_answer(
    'dddddddd-0000-4000-8000-000000000301', 1, pg_temp.correct_text('W1', 1)
  );
  if v_repeat <> v_first then
    raise exception 'FAIL: fresh row did not lock q1: % vs %', v_repeat, v_first;
  end if;

  select selected_option into v_selected
  from public.quiz_answer_checks
  where quiz_id = 'dddddddd-0000-4000-8000-000000000301'
    and question_index = 1;
  if v_selected <> pg_temp.wrong_text('W1', 1) then
    raise exception 'FAIL: fresh q1 recorded option changed to %', v_selected;
  end if;
end $$;
\echo 'PASS a fresh row still locks the first answer'

-- ---------------------------------------------------------------------------
-- 3. submit ignores expired rows, keeps fresh locks, and clears both
-- ---------------------------------------------------------------------------

-- Add an expired row on q2 holding the correct option. Submit will send the
-- WRONG option for q2, so the expired row must be ignored (q2 scores wrong).
reset role;
insert into public.quiz_answer_checks (user_id, quiz_id, question_index, selected_option, checked_at) values
  ('dddddddd-0000-4000-8000-000000000004', 'dddddddd-0000-4000-8000-000000000301', 2, pg_temp.correct_text('W1', 2), now() - interval '10 hours')
on conflict (user_id, quiz_id, question_index) do update set
  selected_option = excluded.selected_option,
  checked_at = excluded.checked_at;
set local role authenticated;

do $$
declare
  v_result jsonb;
  v_profile public.user_profiles%rowtype;
begin
  -- Rows before submit: q0 fresh correct, q1 fresh wrong, q2 expired correct,
  -- q6 fresh correct.
  if (select count(*) from public.quiz_answer_checks
      where quiz_id = 'dddddddd-0000-4000-8000-000000000301') <> 4 then
    raise exception 'FAIL: expected 3 fresh + 1 expired row before submit';
  end if;

  -- Submitted answers: everything correct except q2 (wrong).
  -- Expected scoring:
  --   q0 fresh correct -> correct
  --   q1 fresh wrong (submitted correct) -> wrong, fresh lock respected
  --   q2 expired correct (submitted wrong) -> wrong, expired row ignored
  --   q3, q4, q5, q6, q7, q8, q9 -> submitted correct -> 7 correct
  -- => 8/10 = 80%, 80 XP, 1 gem, 1 energy (unchanged reward rules).
  v_result := public.submit_quiz_attempt(
    'dddddddd-0000-4000-8000-000000000301',
    'dddddddd-0000-4000-8000-000000000201',
    pg_temp.answers('W1', 2),
    90
  );

  if (v_result->>'score')::integer <> 8 then
    raise exception 'FAIL: expected score 8 (expired q2 ignored, fresh q1 locked), got %', v_result->>'score';
  end if;
  if (v_result->>'percentage')::integer <> 80 then
    raise exception 'FAIL: expected 80%%, got %', v_result->>'percentage';
  end if;
  if (v_result->>'xpEarned')::integer <> 80
     or (v_result->>'gemsEarned')::integer <> 1
     or (v_result->>'energyUsed')::integer <> 0
     or v_result->>'energyOutcome' <> 'free_pass'
     or (v_result->>'isReview')::boolean is not false then
    raise exception 'FAIL: reward or energy rules changed: %', v_result;
  end if;

  if (v_result->'review'->0->>'isCorrect')::boolean is not true
     or (v_result->'review'->1->>'isCorrect')::boolean is not false
     or (v_result->'review'->2->>'isCorrect')::boolean is not false
     or (v_result->'review'->3->>'isCorrect')::boolean is not true then
    raise exception 'FAIL: review does not reflect fresh/expired handling: %', v_result->'review';
  end if;
  if (v_result->'review'->1->>'correctText') <> pg_temp.correct_text('W1', 1)
     or (v_result->'review'->2->>'correctText') <> pg_temp.correct_text('W1', 2) then
    raise exception 'FAIL: review correctText mismatch';
  end if;

  select * into v_profile from public.user_profiles
  where user_id = 'dddddddd-0000-4000-8000-000000000004';
  if v_profile.xp <> 80 or v_profile.gems <> 1 or v_profile.energy <> 5 then
    raise exception 'FAIL: profile totals changed: xp=% gems=% energy=%', v_profile.xp, v_profile.gems, v_profile.energy;
  end if;

  -- Submit clears every row for the quiz: the fresh q0/q1/q6 rows and the
  -- expired q2 row.
  if exists (
    select 1 from public.quiz_answer_checks
    where quiz_id = 'dddddddd-0000-4000-8000-000000000301'
  ) then
    raise exception 'FAIL: submit did not clear fresh and expired rows for the quiz';
  end if;
end $$;

reset role;
do $$
begin
  if exists (
    select 1 from public.quiz_answer_checks
    where quiz_id = 'dddddddd-0000-4000-8000-000000000301'
  ) then
    raise exception 'FAIL: rows still present after submit (owner check)';
  end if;
end $$;
\echo 'PASS a row older than 6h is ignored by submit, a fresh row still locks, and submit clears both fresh and expired rows'

rollback;
