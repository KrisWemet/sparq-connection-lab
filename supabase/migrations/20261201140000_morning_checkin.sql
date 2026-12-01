-- Peter's morning check-in (proposal 2026-12-01).
--
-- 1. daily_sessions.arrival: how the person said they arrived today, in
--    their own word. Private like the rest of the row (owner-only RLS).
--    Used to route today and for aggregate counts only — never to infer
--    traits, never shown to a partner (constitution §8).
-- 2. A rest day counts as a day shown up. On a heavy day the person can
--    choose to rest; the session becomes 'rested', and the forgiving
--    practice-day count treats it like a real step (constitution §6B: rest
--    can be the whole goal; §10: no streak pressure). Still one per day.

ALTER TABLE public.daily_sessions
  ADD COLUMN IF NOT EXISTS arrival text
  CHECK (arrival IN ('steady', 'stretched', 'heavy'));

-- Same body as 20261003160000_practice_days_count_real_steps.sql, with
-- 'rested' added to the statuses that count.
CREATE OR REPLACE FUNCTION public.update_streak_on_session()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_streak RECORD;
  v_day date := COALESCE(NEW.session_local_date, CURRENT_DATE);
BEGIN
  IF TG_OP = 'INSERT' THEN
    UPDATE public.profiles SET discovery_day = NEW.discovery_day WHERE id = NEW.user_id;
  END IF;

  -- A real step, or a chosen rest day, counts.
  IF NEW.status NOT IN ('morning_viewed', 'completed', 'rested') THEN
    RETURN NEW;
  END IF;
  IF TG_OP = 'UPDATE' AND OLD.status IN ('morning_viewed', 'completed', 'rested') THEN
    RETURN NEW; -- this session already counted
  END IF;

  SELECT * INTO v_streak FROM public.user_streaks WHERE user_id = NEW.user_id;

  IF v_streak IS NULL THEN
    INSERT INTO public.user_streaks (user_id, current_streak, longest_streak, last_session_date, total_sessions)
    VALUES (NEW.user_id, 1, 1, v_day, 1);
  ELSIF v_streak.last_session_date >= v_day THEN
    NULL; -- already counted today — no double count
  ELSE
    UPDATE public.user_streaks SET
      current_streak = v_streak.current_streak + 1,
      longest_streak = GREATEST(v_streak.longest_streak, v_streak.current_streak + 1),
      last_session_date = v_day,
      total_sessions = v_streak.total_sessions + 1,
      updated_at = now()
    WHERE user_id = NEW.user_id;
  END IF;

  UPDATE public.profiles SET
    streak_count = (SELECT current_streak FROM public.user_streaks WHERE user_id = NEW.user_id),
    last_daily_activity = now()
  WHERE id = NEW.user_id;

  RETURN NEW;
END;
$function$;
