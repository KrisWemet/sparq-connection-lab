-- A North Star the user sets down for now (Chris, 2026-12-01; eval L2,
-- constitution §5: "that goal doesn't fit anymore" is an honest answer).
--
-- 'set_down' is not active: Peter stops orienting to it, mission ideas and
-- honest-challenge moments stop, and the dashboard card hides it. The row
-- keeps their words so they can pick it back up. A few weeks later, Peter
-- may offer once to find new words (north-star.ts); "not now" leaves it set
-- down for good. Owner-only RLS is unchanged.

ALTER TABLE public.north_stars DROP CONSTRAINT IF EXISTS north_stars_status_check;
ALTER TABLE public.north_stars ADD CONSTRAINT north_stars_status_check
  CHECK (status IN ('seeded', 'laddering', 'active', 'retired', 'declined', 'set_down'));

ALTER TABLE public.north_stars ADD COLUMN IF NOT EXISTS set_down_at timestamptz;
