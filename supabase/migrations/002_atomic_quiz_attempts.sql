-- Keep quiz scoring and all gamification side effects in one transaction.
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
  v_today DATE := (NOW() AT TIME ZONE 'UTC')::DATE;
  v_yesterday DATE := ((NOW() AT TIME ZONE 'UTC')::DATE - 1);
  v_current_streak INTEGER;
  v_last_study_date DATE;
  v_energy INTEGER;
  v_energy_earned INTEGER;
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

  SELECT p.*
  INTO v_profile
  FROM public.user_profiles AS p
  WHERE p.user_id = v_user_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Study profile was not found';
  END IF;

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

  IF v_energy < 1 THEN
    RAISE EXCEPTION 'You are out of energy. Refill before starting another quiz.';
  END IF;

  v_energy := v_energy - 1;
  v_percentage := ROUND((v_score::NUMERIC / v_total_questions) * 100);
  v_xp_earned := v_score * 10 + CASE WHEN v_score = v_total_questions THEN 25 ELSE 0 END;
  v_gems_earned := CASE WHEN v_score = v_total_questions THEN 5 ELSE 1 END;
  v_last_study_date := v_profile.last_study_date;
  v_current_streak := CASE
    WHEN v_last_study_date = v_today THEN COALESCE(v_profile.current_streak, 0)
    WHEN v_last_study_date = v_yesterday THEN COALESCE(v_profile.current_streak, 0) + 1
    ELSE 1
  END;
  v_next_xp := COALESCE(v_profile.xp, 0) + v_xp_earned;

  UPDATE public.user_profiles
  SET xp = v_next_xp,
      level = FLOOR(v_next_xp / 100) + 1,
      current_streak = v_current_streak,
      longest_streak = GREATEST(COALESCE(v_profile.longest_streak, 0), v_current_streak),
      last_study_date = v_today,
      energy = v_energy,
      energy_last_refill = v_energy_last_refill,
      gems = COALESCE(v_profile.gems, 0) + v_gems_earned,
      today_study_seconds = CASE
        WHEN v_last_study_date = v_today
          THEN COALESCE(v_profile.today_study_seconds, 0) + p_time_spent_seconds
        ELSE p_time_spent_seconds
      END
  WHERE user_id = v_user_id;

  INSERT INTO public.quiz_attempts (
    quiz_id, user_id, zone_id, score, total_questions, energy_used,
    gems_earned, xp_earned, duration_seconds
  )
  VALUES (
    p_quiz_id, v_user_id, p_zone_id, v_score, v_total_questions, 1,
    v_gems_earned, v_xp_earned, p_time_spent_seconds
  )
  RETURNING id INTO v_attempt_id;

  INSERT INTO public.gem_transactions (user_id, amount, reason)
  VALUES (
    v_user_id,
    v_gems_earned,
    CASE WHEN v_score = v_total_questions THEN 'perfect_score' ELSE 'quiz_complete' END
  );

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
    'energyUsed', 1,
    'streakUpdated', v_last_study_date IS DISTINCT FROM v_today,
    'nextZoneUnlocked', v_next_zone_unlocked,
    'reviewScheduled', TRUE,
    'zoneStatus', v_zone_status,
    'profile', jsonb_build_object(
      'xp', v_next_xp,
      'level', FLOOR(v_next_xp / 100) + 1,
      'currentStreak', v_current_streak,
      'longestStreak', GREATEST(COALESCE(v_profile.longest_streak, 0), v_current_streak),
      'lastStudyDate', v_today,
      'energy', v_energy,
      'energyLastRefill', v_energy_last_refill,
      'gems', COALESCE(v_profile.gems, 0) + v_gems_earned,
      'streakFreezesAvailable', v_profile.streak_freezes_available,
      'dailyGoalMinutes', v_profile.daily_goal_minutes,
      'todayStudySeconds', CASE
        WHEN v_last_study_date = v_today
          THEN COALESCE(v_profile.today_study_seconds, 0) + p_time_spent_seconds
        ELSE p_time_spent_seconds
      END
    )
  );
END;
$$;

REVOKE ALL ON FUNCTION public.submit_quiz_attempt(UUID, UUID, JSONB, INTEGER) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.submit_quiz_attempt(UUID, UUID, JSONB, INTEGER) TO authenticated;