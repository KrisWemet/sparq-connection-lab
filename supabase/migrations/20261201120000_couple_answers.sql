-- "Open together": the same question for both partners, answered privately.
-- An answer becomes visible to the partner only when BOTH partners chose
-- Open together for that day's question, and only while they are still
-- linked (constitution §8: nothing is shared or revealed without its
-- author's tap). Enforced here, in data access, not in prompts (§12).
--
-- A partner can never tell "kept private" from "not answered": the only
-- partner signal is couple_partner_waiting(), which is true only after the
-- partner themselves tapped Open together.

CREATE TABLE IF NOT EXISTS public.couple_answers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  couple_space_id uuid NOT NULL REFERENCES public.couple_spaces(id) ON DELETE CASCADE,
  date_key date NOT NULL,
  prompt_id text NOT NULL CHECK (char_length(prompt_id) BETWEEN 1 AND 80),
  author_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  body text NOT NULL CHECK (char_length(body) BETWEEN 1 AND 1000),
  open_together boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (couple_space_id, date_key, author_id)
);
CREATE INDEX IF NOT EXISTS couple_answers_space_date_idx
  ON public.couple_answers (couple_space_id, date_key DESC);
ALTER TABLE public.couple_answers ENABLE ROW LEVEL SECURITY;

-- The caller belongs to this space AND both profiles still point at each
-- other. SECURITY DEFINER because profiles RLS hides the partner's row.
CREATE OR REPLACE FUNCTION public.couple_space_is_live(p_space uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.couple_spaces cs
    JOIN public.profiles pa ON pa.id = cs.user_a_id
    JOIN public.profiles pb ON pb.id = cs.user_b_id
    WHERE cs.id = p_space
      AND auth.uid() IN (cs.user_a_id, cs.user_b_id)
      AND pa.partner_id = cs.user_b_id
      AND pb.partner_id = cs.user_a_id
  );
$$;

-- Both members of the caller's space opened their answer to the same
-- question on this day. SECURITY DEFINER so a policy on couple_answers can
-- look at the partner's row without recursing through its own RLS.
CREATE OR REPLACE FUNCTION public.couple_answers_both_open(p_space uuid, p_date date)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT count(*) = 2 AND count(DISTINCT ca.prompt_id) = 1
  FROM public.couple_answers ca
  JOIN public.couple_spaces cs ON cs.id = ca.couple_space_id
  WHERE ca.couple_space_id = p_space
    AND ca.date_key = p_date
    AND ca.open_together
    AND ca.author_id IN (cs.user_a_id, cs.user_b_id)
    AND auth.uid() IN (cs.user_a_id, cs.user_b_id);
$$;

-- The only signal about the partner before a reveal: they answered AND
-- chose Open together (their own explicit action). Never true for an
-- answer they kept private.
CREATE OR REPLACE FUNCTION public.couple_partner_waiting(p_space uuid, p_date date)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT public.couple_space_is_live(p_space) AND EXISTS (
    SELECT 1
    FROM public.couple_answers ca
    WHERE ca.couple_space_id = p_space
      AND ca.date_key = p_date
      AND ca.author_id <> auth.uid()
      AND ca.open_together
  );
$$;

REVOKE ALL ON FUNCTION public.couple_space_is_live(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.couple_answers_both_open(uuid, date) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.couple_partner_waiting(uuid, date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.couple_space_is_live(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.couple_answers_both_open(uuid, date) TO authenticated;
GRANT EXECUTE ON FUNCTION public.couple_partner_waiting(uuid, date) TO authenticated;

-- Read: your own answers always; your partner's only once you both opened
-- that day's answers and you are still linked.
DROP POLICY IF EXISTS couple_answers_read ON public.couple_answers;
CREATE POLICY couple_answers_read ON public.couple_answers
  FOR SELECT USING (
    author_id = auth.uid()
    OR (
      open_together
      AND public.couple_space_is_live(couple_space_id)
      AND public.couple_answers_both_open(couple_space_id, date_key)
    )
  );

-- Write: only your own answer, only in a live space of yours.
DROP POLICY IF EXISTS couple_answers_author_insert ON public.couple_answers;
CREATE POLICY couple_answers_author_insert ON public.couple_answers
  FOR INSERT WITH CHECK (
    author_id = auth.uid() AND public.couple_space_is_live(couple_space_id)
  );
DROP POLICY IF EXISTS couple_answers_author_update ON public.couple_answers;
CREATE POLICY couple_answers_author_update ON public.couple_answers
  FOR UPDATE USING (author_id = auth.uid())
  WITH CHECK (author_id = auth.uid() AND public.couple_space_is_live(couple_space_id));
DROP POLICY IF EXISTS couple_answers_author_delete ON public.couple_answers;
CREATE POLICY couple_answers_author_delete ON public.couple_answers
  FOR DELETE USING (author_id = auth.uid());

-- Once both answers are open, the words are what the partner saw: they
-- can't be rewritten in place. Taking an answer back (open_together = false)
-- is always allowed and hides both answers again.
CREATE OR REPLACE FUNCTION public.couple_answers_guard()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF NEW.couple_space_id IS DISTINCT FROM OLD.couple_space_id
     OR NEW.date_key IS DISTINCT FROM OLD.date_key
     OR NEW.prompt_id IS DISTINCT FROM OLD.prompt_id
     OR NEW.author_id IS DISTINCT FROM OLD.author_id THEN
    RAISE EXCEPTION 'couple_answers: only body and open_together can change';
  END IF;
  IF NEW.body IS DISTINCT FROM OLD.body
     AND OLD.open_together
     AND public.couple_answers_both_open(OLD.couple_space_id, OLD.date_key) THEN
    RAISE EXCEPTION 'couple_answers: an opened answer is locked'
      USING ERRCODE = 'check_violation';
  END IF;
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.couple_answers_guard() FROM PUBLIC, anon;

DROP TRIGGER IF EXISTS couple_answers_guard ON public.couple_answers;
CREATE TRIGGER couple_answers_guard
  BEFORE UPDATE ON public.couple_answers
  FOR EACH ROW EXECUTE FUNCTION public.couple_answers_guard();
