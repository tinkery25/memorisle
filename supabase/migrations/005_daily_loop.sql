-- 005_daily_loop.sql
--
-- Daily loop pack: local-timezone streaks, streak-freeze economy, daily quests,
-- study-day history, free review attempts, and celebration flags on the attempt
-- result. Safe to re-run.

-- ---------------------------------------------------------------------------
-- Profile settings
-- ---------------------------------------------------------------------------

ALTER TABLE public.user_profiles
  ADD COLUMN IF NOT EXISTS timezone TEXT DEFAULT 'UTC',
  ADD COLUMN IF NOT EXISTS reminder_time TIME DEFAULT '19:00',
  ADD COLUMN IF NOT EXISTS notifications_enabled BOOLEAN DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS onboarded BOOLEAN DEFAULT FALSE;

-- Existing rows get explicit values so `COALESCE` is unnecessary everywhere.
UPDATE public.user_profiles
SET timezone = COALESCE(NULLIF(timezone, ''), 'UTC'),
    reminder_time = COALESCE(reminder_time, '19:00'),
    notifications_enabled = COALESCE(notifications_enabled, FALSE),
    onboarded = COALESCE(onboarded, FALSE);

-- ---------------------------------------------------------------------------
-- Study days (one row per local calendar day the learner studied or froze)
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.study_days (
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  day DATE NOT NULL,
  source TEXT NOT NULL DEFAULT 'quiz' CHECK (source IN ('quiz', 'freeze', 'legacy')),
  created_at TIMESTAMPTZ DEFAULT NOW(),
  PRIMARY KEY (user_id, day)
);

ALTER TABLE public.study_days ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Users can view own study days" ON public.study_days;
DROP POLICY IF EXISTS "Users can insert own study days" ON public.study_days;
CREATE POLICY "Users can view own study days" ON public.study_days
  FOR SELECT USING (auth.uid() = user_id);
GRANT SELECT ON public.study_days TO authenticated;

-- Backfill history from existing attempts, using each learner's timezone. This
-- runs before the functions below, so the UTC helper is intentionally inline.
INSERT INTO public.study_days (user_id, day, source)
SELECT DISTINCT
  attempts.user_id,
  (attempts.completed_at AT TIME ZONE COALESCE(NULLIF(profiles.timezone, ''), 'UTC'))::DATE,
  'legacy'
FROM public.quiz_attempts AS attempts
JOIN public.user_profiles AS profiles ON profiles.user_id = attempts.user_id
ON CONFLICT (user_id, day) DO NOTHING;

-- ---------------------------------------------------------------------------
-- Daily quests
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.daily_quests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  quest_date DATE NOT NULL,
  quest_key TEXT NOT NULL CHECK (quest_key IN ('complete_zone', 'high_score', 'review_zone')),
  target INTEGER NOT NULL DEFAULT 1 CHECK (target > 0),
  progress INTEGER NOT NULL DEFAULT 0 CHECK (progress >= 0),
  reward_gems INTEGER NOT NULL DEFAULT 5 CHECK (reward_gems >= 0),
  claimed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE (user_id, quest_date, quest_key)
);

CREATE INDEX IF NOT EXISTS daily_quests_user_date_idx
  ON public.daily_quests (user_id, quest_date);

ALTER TABLE public.daily_quests ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Users can view own daily quests" ON public.daily_quests;
CREATE POLICY "Users can view own daily quests" ON public.daily_quests
  FOR SELECT USING (auth.uid() = user_id);
GRANT SELECT ON public.daily_quests TO authenticated;

-- Writes happen only through the SECURITY DEFINER functions below.

-- ---------------------------------------------------------------------------
-- Gem transaction reasons
-- ---------------------------------------------------------------------------

ALTER TABLE public.gem_transactions DROP CONSTRAINT IF EXISTS gem_transactions_reason_check;
ALTER TABLE public.gem_transactions ADD CONSTRAINT gem_transactions_reason_check
  CHECK (reason IN (
    'quiz_complete', 'perfect_score', 'streak_freeze', 'energy_refill',
    'daily_goal', 'daily_quest'
  ));

-- ---------------------------------------------------------------------------
-- Local-date helper
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.quizforge_local_date(p_timezone TEXT, p_at TIMESTAMPTZ DEFAULT NOW())
RETURNS DATE
LANGUAGE plpgsql
STABLE
AS $$
DECLARE
  v_timezone TEXT := COALESCE(NULLIF(trim(p_timezone), ''), 'UTC');
  v_date DATE;
BEGIN
  BEGIN
    SELECT (p_at AT TIME ZONE v_timezone)::DATE INTO v_date;
  EXCEPTION WHEN OTHERS THEN
    SELECT (p_at AT TIME ZONE 'UTC')::DATE INTO v_date;
  END;
  RETURN v_date;
END;
$$;

GRANT EXECUTE ON FUNCTION public.quizforge_local_date(TEXT, TIMESTAMPTZ) TO authenticated;

-- ---------------------------------------------------------------------------
-- Ensure today's quests
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.ensure_daily_quests(p_timezone TEXT DEFAULT NULL)
RETURNS SETOF public.daily_quests
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id UUID := auth.uid();
  v_timezone TEXT;
  v_today DATE;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication is required';
  END IF;

  SELECT public.quizforge_local_date(COALESCE(NULLIF(timezone, ''), 'UTC'))
  INTO v_today
  FROM public.user_profiles
  WHERE user_id = v_user_id;

  IF v_today IS NULL THEN
    v_today := public.quizforge_local_date('UTC');
  END IF;

  INSERT INTO public.daily_quests (user_id, quest_date, quest_key, target, reward_gems)
  VALUES
    (v_user_id, v_today, 'complete_zone', 1, 5),
    (v_user_id, v_today, 'high_score', 1, 5),
    (v_user_id, v_today, 'review_zone', 1, 5)
  ON CONFLICT (user_id, quest_date, quest_key) DO NOTHING;

  RETURN QUERY
    SELECT quests.*
    FROM public.daily_quests AS quests
    WHERE quests.user_id = v_user_id
      AND quests.quest_date = v_today
    ORDER BY CASE quests.quest_key
      WHEN 'complete_zone' THEN 1
      WHEN 'high_score' THEN 2
      ELSE 3
    END;
END;
$$;

GRANT EXECUTE ON FUNCTION public.ensure_daily_quests(TEXT) TO authenticated;

-- ---------------------------------------------------------------------------
-- Claim a completed quest
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.claim_daily_quest(p_quest_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id UUID := auth.uid();
  v_quest public.daily_quests%ROWTYPE;
  v_timezone TEXT;
  v_today DATE;
  v_gems INTEGER;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication is required';
  END IF;

  SELECT COALESCE(NULLIF(timezone, ''), 'UTC'), public.quizforge_local_date(timezone)
  INTO v_timezone, v_today
  FROM public.user_profiles
  WHERE user_id = v_user_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Study profile was not found';
  END IF;

  SELECT *
  INTO v_quest
  FROM public.daily_quests
  WHERE id = p_quest_id
    AND user_id = v_user_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Quest was not found';
  END IF;
  IF v_quest.quest_date <> v_today THEN
    RAISE EXCEPTION 'That quest has expired';
  END IF;
  IF v_quest.claimed_at IS NOT NULL THEN
    RAISE EXCEPTION 'That reward was already claimed';
  END IF;
  IF v_quest.progress < v_quest.target THEN
    RAISE EXCEPTION 'Quest is not complete yet';
  END IF;

  UPDATE public.daily_quests
  SET claimed_at = NOW()
  WHERE id = v_quest.id;

  UPDATE public.user_profiles
  SET gems = COALESCE(gems, 0) + v_quest.reward_gems
  WHERE user_id = v_user_id
  RETURNING gems INTO v_gems;

  INSERT INTO public.gem_transactions (user_id, amount, reason)
  VALUES (v_user_id, v_quest.reward_gems, 'daily_quest');

  RETURN jsonb_build_object(
    'questId', v_quest.id,
    'gems', v_gems,
    'rewardGems', v_quest.reward_gems,
    'timezone', v_timezone
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.claim_daily_quest(UUID) TO authenticated;

-- ---------------------------------------------------------------------------
-- Streak freeze economy
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.purchase_streak_freeze()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id UUID := auth.uid();
  v_cost INTEGER := 50;
  v_max INTEGER := 2;
  v_gems INTEGER;
  v_freezes INTEGER;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication is required';
  END IF;

  SELECT gems, streak_freezes_available
  INTO v_gems, v_freezes
  FROM public.user_profiles
  WHERE user_id = v_user_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Study profile was not found';
  END IF;

  IF v_freezes >= v_max THEN
    RAISE EXCEPTION 'You can hold at most % streak freezes', v_max;
  END IF;
  IF v_gems < v_cost THEN
    RAISE EXCEPTION 'Streak freezes cost % gems and you have %', v_cost, v_gems;
  END IF;

  UPDATE public.user_profiles
  SET gems = v_gems - v_cost,
      streak_freezes_available = v_freezes + 1
  WHERE user_id = v_user_id;

  INSERT INTO public.gem_transactions (user_id, amount, reason)
  VALUES (v_user_id, -v_cost, 'streak_freeze');

  RETURN jsonb_build_object(
    'gems', v_gems - v_cost,
    'streakFreezesAvailable', v_freezes + 1,
    'cost', v_cost
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.purchase_streak_freeze() TO authenticated;

-- ---------------------------------------------------------------------------
-- Atomic attempt scoring + the daily loop
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.submit_quiz_attempt(
  p_quiz_id UUID,
  p_zone_id UUID,
  p_answers JSONB,
  p_time_spent_seconds INTEGER DEFAULT 0
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id UUID := auth.uid();
  v_quiz public.quizzes%ROWTYPE;
  v_zone public.zones%ROWTYPE;
  v_profile public.user_profiles%ROWTYPE;
  v_index INTEGER;
  v_answer JSONB;
  v_selected TEXT;
  v_correct_option INTEGER;
  v_score INTEGER := 0;
  v_total_questions INTEGER := 10;
  v_timezone TEXT;
  v_today DATE;
  v_yesterday DATE;
  v_current_streak INTEGER;
  v_previous_streak INTEGER;
  v_previous_level INTEGER;
  v_next_level INTEGER;
  v_last_study_date DATE;
  v_energy INTEGER;
  v_energy_earned INTEGER;
  v_energy_used INTEGER := 0;
  v_energy_last_refill TIMESTAMPTZ;
  v_xp_earned INTEGER;
  v_gems_earned INTEGER;
  v_next_xp INTEGER;
  v_percentage INTEGER;
  v_zone_status TEXT;
  v_next_zone_unlocked BOOLEAN := FALSE;
  v_review_days INTEGER;
  v_attempt_id UUID;
  v_total_zones INTEGER;
  v_mastered_zones INTEGER;
  v_existing_repetitions INTEGER;
  v_is_review BOOLEAN := FALSE;
  v_freeze_used BOOLEAN := FALSE;
  v_freezes INTEGER;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication is required';
  END IF;

  IF p_quiz_id IS NULL OR p_zone_id IS NULL THEN
    RAISE EXCEPTION 'Quiz and zone are required';
  END IF;

  IF p_time_spent_seconds < 0 THEN
    RAISE EXCEPTION 'Time spent cannot be negative';
  END IF;

  IF jsonb_typeof(p_answers) <> 'array' OR jsonb_array_length(p_answers) <> v_total_questions THEN
    RAISE EXCEPTION 'A complete 10-question answer set is required';
  END IF;

  SELECT q.*
  INTO v_quiz
  FROM public.quizzes AS q
  WHERE q.id = p_quiz_id
    AND q.zone_id = p_zone_id
    AND q.user_id = v_user_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Quiz was not found';
  END IF;

  IF jsonb_typeof(v_quiz.questions) <> 'array'
     OR jsonb_array_length(v_quiz.questions) <> v_total_questions THEN
    RAISE EXCEPTION 'Stored quiz must contain exactly 10 questions';
  END IF;

  FOR v_index IN 0..(v_total_questions - 1) LOOP
    v_answer := p_answers -> v_index;

    IF jsonb_typeof(v_answer) <> 'object'
       OR (v_answer ? 'questionIndex') IS FALSE
       OR (v_answer ? 'selectedOption') IS FALSE
       OR (v_answer->>'questionIndex')::INTEGER <> v_index
       OR NULLIF(v_answer->>'selectedOption', '') IS NULL THEN
      RAISE EXCEPTION 'Answers must be submitted in question order';
    END IF;

    v_selected := v_answer->>'selectedOption';
    v_correct_option := (v_quiz.questions -> v_index ->> 'correctOption')::INTEGER;

    IF v_correct_option < 0
       OR v_correct_option > 3
       OR jsonb_typeof(v_quiz.questions -> v_index -> 'options') <> 'array'
       OR v_correct_option >= jsonb_array_length(v_quiz.questions -> v_index -> 'options') THEN
      RAISE EXCEPTION 'Stored quiz question % is malformed', v_index + 1;
    END IF;

    IF v_selected = (v_quiz.questions -> v_index -> 'options' ->> v_correct_option) THEN
      v_score := v_score + 1;
    END IF;
  END LOOP;

  SELECT z.*
  INTO v_zone
  FROM public.zones AS z
  JOIN public.islands AS i ON i.id = z.island_id
  WHERE z.id = p_zone_id
    AND i.user_id = v_user_id
  FOR UPDATE OF z;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Study zone was not found';
  END IF;

  SELECT p.*
  INTO v_profile
  FROM public.user_profiles AS p
  WHERE p.user_id = v_user_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Study profile was not found';
  END IF;

  v_timezone := COALESCE(NULLIF(v_profile.timezone, ''), 'UTC');
  v_today := public.quizforge_local_date(v_timezone);
  v_yesterday := v_today - 1;

  -- A second (or later) attempt on a zone is practice/review: it does not cost
  -- energy, because reviews are the habit the schedule is trying to build.
  v_is_review := COALESCE(v_zone.mastery_score, 0) > 0
    OR EXISTS (
      SELECT 1 FROM public.quiz_attempts AS previous
      WHERE previous.user_id = v_user_id
        AND previous.zone_id = p_zone_id
    );

  v_energy := COALESCE(v_profile.energy, 0);
  v_energy_last_refill := COALESCE(v_profile.energy_last_refill, NOW());
  v_energy_earned := FLOOR(EXTRACT(EPOCH FROM (NOW() - v_energy_last_refill)) / (6 * 60 * 60))::INTEGER;

  IF v_energy_earned > 0 THEN
    v_energy := LEAST(5, v_energy + v_energy_earned);
    v_energy_last_refill := CASE
      WHEN v_energy >= 5 THEN NOW()
      ELSE v_energy_last_refill + make_interval(hours => v_energy_earned * 6)
    END;
  END IF;

  IF NOT v_is_review THEN
    IF v_energy < 1 THEN
      RAISE EXCEPTION 'You are out of energy. Refill before starting another quiz.';
    END IF;
    v_energy := v_energy - 1;
    v_energy_used := 1;
  END IF;

  -- A perfect first attempt refunds its energy point: mastery is the reward,
  -- not a punishment for finishing.
  IF v_score = v_total_questions AND v_energy_used = 1 THEN
    v_energy := LEAST(5, v_energy + 1);
    v_energy_used := 0;
    IF v_energy >= 5 THEN
      v_energy_last_refill := NOW();
    END IF;
  END IF;

  v_previous_streak := COALESCE(v_profile.current_streak, 0);
  v_last_study_date := v_profile.last_study_date;

  -- Auto-spend one freeze for exactly one missed day. A longer gap is a real
  -- break; freezes should not silently erase a week away.
  IF v_last_study_date = v_yesterday - 1
     AND COALESCE(v_profile.streak_freezes_available, 0) > 0 THEN
    v_freezes := v_profile.streak_freezes_available - 1;
    v_last_study_date := v_yesterday;
    v_freeze_used := TRUE;
    INSERT INTO public.study_days (user_id, day, source)
    VALUES (v_user_id, v_yesterday, 'freeze')
    ON CONFLICT (user_id, day) DO NOTHING;
  END IF;

  v_current_streak := CASE
    WHEN v_last_study_date = v_today THEN v_previous_streak
    WHEN v_last_study_date = v_yesterday THEN v_previous_streak + 1
    ELSE 1
  END;

  v_percentage := ROUND((v_score::NUMERIC / v_total_questions) * 100);
  v_xp_earned := v_score * 10 + CASE WHEN v_score = v_total_questions THEN 25 ELSE 0 END;
  v_gems_earned := CASE WHEN v_score = v_total_questions THEN 5 ELSE 1 END;
  v_previous_level := COALESCE(v_profile.level, 1);
  v_next_xp := COALESCE(v_profile.xp, 0) + v_xp_earned;
  v_next_level := FLOOR(v_next_xp / 100) + 1;

  UPDATE public.user_profiles
  SET xp = v_next_xp,
      level = v_next_level,
      current_streak = v_current_streak,
      longest_streak = GREATEST(COALESCE(v_profile.longest_streak, 0), v_current_streak),
      last_study_date = v_today,
      energy = v_energy,
      energy_last_refill = v_energy_last_refill,
      gems = COALESCE(v_profile.gems, 0) + v_gems_earned,
      streak_freezes_available = CASE
        WHEN v_freeze_used THEN v_freezes
        ELSE v_profile.streak_freezes_available
      END,
      today_study_seconds = CASE
        WHEN v_profile.last_study_date = v_today
          THEN COALESCE(v_profile.today_study_seconds, 0) + p_time_spent_seconds
        ELSE p_time_spent_seconds
      END
  WHERE user_id = v_user_id;

  INSERT INTO public.quiz_attempts (
    quiz_id, user_id, zone_id, score, total_questions, energy_used,
    gems_earned, xp_earned, duration_seconds
  )
  VALUES (
    p_quiz_id, v_user_id, p_zone_id, v_score, v_total_questions, v_energy_used,
    v_gems_earned, v_xp_earned, p_time_spent_seconds
  )
  RETURNING id INTO v_attempt_id;

  INSERT INTO public.gem_transactions (user_id, amount, reason)
  VALUES (
    v_user_id,
    v_gems_earned,
    CASE WHEN v_score = v_total_questions THEN 'perfect_score' ELSE 'quiz_complete' END
  );

  INSERT INTO public.study_days (user_id, day, source)
  VALUES (v_user_id, v_today, 'quiz')
  ON CONFLICT (user_id, day) DO NOTHING;

  -- Quest writes are idempotent: the targets are all one-off daily events.
  INSERT INTO public.daily_quests (user_id, quest_date, quest_key, target, reward_gems)
  VALUES
    (v_user_id, v_today, 'complete_zone', 1, 5),
    (v_user_id, v_today, 'high_score', 1, 5),
    (v_user_id, v_today, 'review_zone', 1, 5)
  ON CONFLICT (user_id, quest_date, quest_key) DO NOTHING;

  UPDATE public.daily_quests
  SET progress = GREATEST(progress, 1)
  WHERE user_id = v_user_id
    AND quest_date = v_today
    AND quest_key = 'complete_zone';

  IF v_score >= 8 THEN
    UPDATE public.daily_quests
    SET progress = GREATEST(progress, 1)
    WHERE user_id = v_user_id
      AND quest_date = v_today
      AND quest_key = 'high_score';
  END IF;

  IF v_is_review THEN
    UPDATE public.daily_quests
    SET progress = GREATEST(progress, 1)
    WHERE user_id = v_user_id
      AND quest_date = v_today
      AND quest_key = 'review_zone';
  END IF;

  v_zone_status := CASE WHEN v_percentage >= 80 THEN 'mastered' ELSE 'in_progress' END;

  UPDATE public.zones
  SET mastery_score = v_percentage,
      status = v_zone_status
  WHERE id = p_zone_id;

  IF v_percentage >= COALESCE(v_zone.unlock_threshold, 70) THEN
    UPDATE public.zones
    SET status = 'available'
    WHERE id = (
      SELECT next_zone.id
      FROM public.zones AS next_zone
      WHERE next_zone.island_id = v_zone.island_id
        AND next_zone.zone_order = v_zone.zone_order + 1
        AND next_zone.status = 'locked'
    )
    AND status = 'locked';
    v_next_zone_unlocked := FOUND;
  END IF;

  v_review_days := CASE
    WHEN v_score = v_total_questions THEN 7
    WHEN v_score >= 7 THEN 3
    ELSE 1
  END;

  SELECT repetitions
  INTO v_existing_repetitions
  FROM public.review_schedule
  WHERE user_id = v_user_id
    AND zone_id = p_zone_id
  FOR UPDATE;

  INSERT INTO public.review_schedule (
    user_id, zone_id, next_review_date, interval_days, repetitions, last_reviewed_at
  )
  VALUES (
    v_user_id, p_zone_id, v_today + v_review_days, v_review_days,
    COALESCE(v_existing_repetitions, 0) + 1, NOW()
  )
  ON CONFLICT (user_id, zone_id) DO UPDATE SET
    next_review_date = EXCLUDED.next_review_date,
    interval_days = EXCLUDED.interval_days,
    repetitions = EXCLUDED.repetitions,
    last_reviewed_at = EXCLUDED.last_reviewed_at;

  SELECT COUNT(*)::INTEGER, COUNT(*) FILTER (WHERE status = 'mastered')::INTEGER
  INTO v_total_zones, v_mastered_zones
  FROM public.zones
  WHERE island_id = v_zone.island_id;

  UPDATE public.islands
  SET total_zones = v_total_zones,
      mastered_zones = v_mastered_zones,
      progress_percentage = CASE
        WHEN v_total_zones > 0 THEN (v_mastered_zones::NUMERIC / v_total_zones) * 100
        ELSE 0
      END
  WHERE id = v_zone.island_id;

  RETURN jsonb_build_object(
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
    'streakUpdated', v_profile.last_study_date IS DISTINCT FROM v_today,
    'nextZoneUnlocked', v_next_zone_unlocked,
    'reviewScheduled', TRUE,
    'zoneStatus', v_zone_status,
    'profile', jsonb_build_object(
      'xp', v_next_xp,
      'level', v_next_level,
      'currentStreak', v_current_streak,
      'longestStreak', GREATEST(COALESCE(v_profile.longest_streak, 0), v_current_streak),
      'lastStudyDate', v_today,
      'energy', v_energy,
      'energyLastRefill', v_energy_last_refill,
      'gems', COALESCE(v_profile.gems, 0) + v_gems_earned,
      'streakFreezesAvailable', CASE
        WHEN v_freeze_used THEN v_freezes
        ELSE v_profile.streak_freezes_available
      END,
      'dailyGoalMinutes', v_profile.daily_goal_minutes,
      'todayStudySeconds', CASE
        WHEN v_profile.last_study_date = v_today
          THEN COALESCE(v_profile.today_study_seconds, 0) + p_time_spent_seconds
        ELSE p_time_spent_seconds
      END,
      'timezone', v_timezone,
      'reminderTime', v_profile.reminder_time,
      'notificationsEnabled', v_profile.notifications_enabled,
      'onboarded', v_profile.onboarded,
      'displayName', v_profile.display_name
    )
  );
END;
$$;

REVOKE ALL ON FUNCTION public.submit_quiz_attempt(UUID, UUID, JSONB, INTEGER) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.submit_quiz_attempt(UUID, UUID, JSONB, INTEGER) TO authenticated;
