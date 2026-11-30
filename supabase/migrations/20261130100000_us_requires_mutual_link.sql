-- "Us" is readable only while the partner link is mutual (constitution §8;
-- docs/RELATIONSHIP_MODEL.md rule 2).
--
-- Gap: unlink_partner() clears profiles.partner_id, but the couple_spaces row
-- stays, and the shared_items / interaction_cycles policies only asked "are
-- you user_a or user_b of this space?". After an unlink, both former partners
-- could still read everything either of them had shared.
--
-- Decided (Chris, 2026-11-30): after an unlink the shared space is hidden from
-- BOTH people. Rows are kept: if the same two people link again,
-- ensure_couple_space() returns the same space and it all comes back. Each
-- author still gets their own shared items in Download my data (service role,
-- by author_id).
--
-- The check lives in a SECURITY DEFINER helper: profiles RLS hides the
-- partner's row, and a couple_spaces policy that selected from couple_spaces
-- would recurse.

CREATE OR REPLACE FUNCTION public.is_linked_couple_space(space uuid)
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
    WHERE cs.id = space
      AND auth.uid() IN (cs.user_a_id, cs.user_b_id)
      AND pa.partner_id = cs.user_b_id
      AND pb.partner_id = cs.user_a_id
  );
$$;
REVOKE ALL ON FUNCTION public.is_linked_couple_space(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_linked_couple_space(uuid) TO authenticated;
COMMENT ON FUNCTION public.is_linked_couple_space(uuid) IS
  'True only when the caller is a member of this couple space AND both profiles still point at each other. Used by the Us policies.';

-- ── couple_spaces ──────────────────────────────────────────────────────────
DROP POLICY IF EXISTS couple_spaces_members_read ON public.couple_spaces;
CREATE POLICY couple_spaces_members_read ON public.couple_spaces
  FOR SELECT TO authenticated
  USING (public.is_linked_couple_space(id));

-- ── shared_items ───────────────────────────────────────────────────────────
DROP POLICY IF EXISTS shared_items_members_read ON public.shared_items;
CREATE POLICY shared_items_members_read ON public.shared_items
  FOR SELECT TO authenticated
  USING (public.is_linked_couple_space(couple_space_id));

DROP POLICY IF EXISTS shared_items_author_insert ON public.shared_items;
CREATE POLICY shared_items_author_insert ON public.shared_items
  FOR INSERT TO authenticated
  WITH CHECK (author_id = auth.uid() AND public.is_linked_couple_space(couple_space_id));

-- shared_items_author_delete is unchanged (author only). A delete that finds
-- its row by id also has to pass the read policy above, so hidden items stay
-- untouched until the couple links again.

-- ── interaction_cycles ─────────────────────────────────────────────────────
DROP POLICY IF EXISTS interaction_cycles_members ON public.interaction_cycles;
CREATE POLICY interaction_cycles_members ON public.interaction_cycles
  FOR ALL TO authenticated
  USING (public.is_linked_couple_space(couple_space_id))
  WITH CHECK (public.is_linked_couple_space(couple_space_id));
