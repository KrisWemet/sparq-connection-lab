// North Star surface endpoint (spec §5/§6). GET → active line for the
// placecard, plus set-down words if they set one down; POST → graduation
// boundary actions (reaffirm / shift) and set_down / pick_up (eval L2).

import type { NextApiRequest, NextApiResponse } from 'next';
import { getAuthedContext } from '@/lib/server/supabase-auth';
import { getActiveNorthStar, getSetDownNorthStar, pickUpNorthStar, setDownNorthStar } from '@/lib/server/north-star';

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const ctx = await getAuthedContext(req);
  if (!ctx) return res.status(401).json({ error: 'Unauthorized' });

  if (req.method === 'GET') {
    const line = await getActiveNorthStar(ctx.supabase, ctx.userId);
    const setDownLine = line ? null : await getSetDownNorthStar(ctx.supabase, ctx.userId);
    return res.status(200).json({ line, set_down_line: setDownLine });
  }

  if (req.method === 'POST') {
    const { action } = (req.body || {}) as { action?: string };
    // The user's own choice: set it down for now, or pick it back up.
    if (action === 'set_down' || action === 'pick_up') {
      const ok = action === 'set_down'
        ? await setDownNorthStar(ctx.supabase, ctx.userId)
        : await pickUpNorthStar(ctx.supabase, ctx.userId);
      if (!ok) return res.status(409).json({ error: action === 'set_down' ? 'Nothing to set down' : 'Nothing to pick up' });
      return res.status(200).json({ ok: true });
    }
    if (action !== 'reaffirm' && action !== 'shift') {
      return res.status(400).json({ error: "action must be 'reaffirm', 'shift', 'set_down' or 'pick_up'" });
    }
    const update = action === 'reaffirm'
      ? { reaffirmed_at: new Date().toISOString() }
      // Spec §4(b): "attempt counter treated as reset" — each user-initiated
      // shift earns a fresh set of (max 3, cooldown-spaced) re-ladder attempts.
      // Without the reset, a lifetime counter at cap makes this button
      // permanently inert.
      : { needs_reladder: true, attempt_count: 0, last_attempt_at: null };
    const { error } = await ctx.supabase
      .from('north_stars')
      .update(update)
      .eq('user_id', ctx.userId)
      .eq('status', 'active');
    if (error) return res.status(500).json({ error: 'Failed to update' });
    return res.status(200).json({ ok: true });
  }

  return res.status(405).json({ error: 'Method not allowed' });
}
