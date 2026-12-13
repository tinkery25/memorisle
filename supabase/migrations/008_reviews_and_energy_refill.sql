-- 008_reviews_and_energy_refill.sql
--
-- Two launch-loop improvements:
--   1. Review due data can be derived per zone (used by the island trail).
--   2. Gems can refill study energy to full once per local day.
--
-- The refill is deliberately a gem sink, not a real-money product. The server
-- owns the price, the once-per-day cap, and the write; the browser can only
-- ask. Reviews stay free forever.

-- Faster lookup for the once-per-day check and for ledger views.
CREATE INDEX IF NOT EXISTS gem_transactions_user_reason_created_idx
  ON public.gem_transactions (user_id, reason, created_at DESC);

-- ---------------------------------------------------------------------------
-- Refill energy to full with gems
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.refill_energy_with_gems()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id UUID := auth.uid();
  v_cost INTEGER := 40;
  v_full INTEGER := 5;
  v_gems INTEGER;
  v_energy INTEGER;
  v_timezone TEXT;
  v_today DATE;
  v_last_refill TIMESTAMPTZ;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication is required';
  END IF;

  SELECT gems, energy, COALESCE(NULLIF(timezone, ''), 'UTC')
  INTO v_gems, v_energy, v_timezone
  FROM public.user_profiles
  WHERE user_id = v_user_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Study profile was not found';
  END IF;

  IF v_energy >= v_full THEN
    RAISE EXCEPTION 'Energy is already full';
  END IF;

  v_today := public.quizforge_local_date(v_timezone);

  IF EXISTS (
    SELECT 1
    FROM public.gem_transactions AS gt
    WHERE gt.user_id = v_user_id
      AND gt.reason = 'energy_refill'
      AND public.quizforge_local_date(v_timezone, gt.created_at) = v_today
  ) THEN
    RAISE EXCEPTION 'You have already refilled energy today';
  END IF;

  IF v_gems < v_cost THEN
    RAISE EXCEPTION 'Refilling energy costs % gems and you have %', v_cost, v_gems;
  END IF;

  UPDATE public.user_profiles
  SET gems = v_gems - v_cost,
      energy = v_full,
      energy_last_refill = NOW()
  WHERE user_id = v_user_id
  RETURNING energy_last_refill INTO v_last_refill;

  INSERT INTO public.gem_transactions (user_id, amount, reason)
  VALUES (v_user_id, -v_cost, 'energy_refill');

  RETURN jsonb_build_object(
    'energy', v_full,
    'energyLastRefill', v_last_refill,
    'gems', v_gems - v_cost,
    'cost', v_cost,
    'energyRefillUsedToday', TRUE
  );
END;
$$;

REVOKE ALL ON FUNCTION public.refill_energy_with_gems() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.refill_energy_with_gems() TO authenticated;
