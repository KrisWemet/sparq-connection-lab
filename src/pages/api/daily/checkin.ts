import type { NextApiRequest, NextApiResponse } from 'next';
import { getAuthedContext } from '@/lib/server/supabase-auth';
import { trackEvent } from '@/lib/server/analytics';
import { parseLocalDate } from '@/lib/server/date-utils';
import { getReturnState } from '@/lib/server/return-state';
import { isMissingSchemaError } from '@/lib/server/schema-fallback';
import { stripMarkdown } from '@/lib/strip-markdown';

/**
 * Peter's morning check-in (proposal 2026-12-01; constitution §6, §6B).
 * Emotional state first, then at most ONE "what happened?", then today.
 * Uses only the caller's own rows (RLS-scoped client). Nothing here reaches
 * a partner (§8); the arrival answer is never used to infer traits.
 *
 * GET  ?date=YYYY-MM-DD&session_id=… → { available, arrival, rested, follow_up, returning }
 * POST { date, session_id, arrival? | rest? | follow_up? }
 *      Missions are answered through PATCH /api/experiments (one code path).
 */

const ARRIVALS = ['steady', 'stretched', 'heavy'] as const;
type Arrival = typeof ARRIVALS[number];

function dayBefore(date: string): string {
  return new Date(Date.parse(`${date}T12:00:00Z`) - 864e5).toISOString().slice(0, 10);
}

type FollowUp = { kind: 'mission' | 'yesterday'; id: string; text: string } | null;

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'GET' && req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }
  const ctx = await getAuthedContext(req);
  if (!ctx) return res.status(401).json({ error: 'Unauthorized' });
  const db = ctx.supabase;

  const input = req.method === 'GET' ? req.query : (req.body || {});
  const date = parseLocalDate(typeof input.date === 'string' ? input.date : undefined);
  const sessionId = typeof input.session_id === 'string' ? input.session_id : null;

  if (req.method === 'POST') {
    const body = req.body || {};

    if (body.arrival !== undefined) {
      if (!sessionId || !ARRIVALS.includes(body.arrival)) return res.status(400).json({ error: 'A session and a valid arrival are required' });
      const { error } = await db.from('daily_sessions').update({ arrival: body.arrival as Arrival })
        .eq('id', sessionId).eq('user_id', ctx.userId);
      if (error) {
        if (isMissingSchemaError(error)) return res.status(200).json({ available: false });
        return res.status(500).json({ error: 'Could not save that' });
      }
      trackEvent(db, ctx.userId, 'checkin_arrival', { arrival: body.arrival });
      return res.status(200).json({ saved: true });
    }

    if (body.rest === true) {
      if (!sessionId) return res.status(400).json({ error: 'A session is required' });
      // Rest counts as a day shown up (migration 20261201140000). Only a day
      // that hasn't started becomes a rest day; a viewed or finished day stays.
      const { data, error } = await db.from('daily_sessions').update({ status: 'rested', arrival: 'heavy' })
        .eq('id', sessionId).eq('user_id', ctx.userId).eq('status', 'morning_ready')
        .select('id').maybeSingle();
      if (error) {
        if (isMissingSchemaError(error)) return res.status(200).json({ available: false });
        return res.status(500).json({ error: 'Could not save that' });
      }
      if (data) trackEvent(db, ctx.userId, 'checkin_rested', {});
      return res.status(200).json({ rested: Boolean(data) });
    }

    const follow = body.follow_up as { kind?: string; id?: string; tried?: unknown; note?: unknown } | undefined;
    if (follow?.kind === 'yesterday' && typeof follow.id === 'string' && typeof follow.tried === 'boolean') {
      const note = typeof follow.note === 'string' ? follow.note.trim().slice(0, 500) : '';
      // Only yesterday's own unfinished session; it is recorded, not completed
      // (proposal decision 4: today's session already exists).
      const { data: row } = await db.from('daily_sessions')
        .select('id, evening_reflection')
        .eq('id', follow.id).eq('user_id', ctx.userId)
        .eq('session_local_date', dayBefore(date)).is('evening_completed_at', null)
        .maybeSingle();
      if (!row) return res.status(404).json({ error: 'Nothing to follow up' });
      const { error } = await db.from('daily_sessions').update({
        practice_attempted: follow.tried,
        ...(note && !row.evening_reflection ? { evening_reflection: note } : {}),
      }).eq('id', row.id).eq('user_id', ctx.userId);
      if (error) return res.status(500).json({ error: 'Could not save that' });
      trackEvent(db, ctx.userId, 'checkin_follow_up', { kind: 'yesterday', tried: follow.tried, with_note: Boolean(note) });
      return res.status(200).json({ saved: true });
    }

    return res.status(400).json({ error: 'Nothing to save' });
  }

  // ── GET ──
  let arrival: Arrival | null = null;
  let rested = false;
  if (sessionId) {
    const { data, error } = await db.from('daily_sessions').select('arrival, status')
      .eq('id', sessionId).eq('user_id', ctx.userId).maybeSingle();
    if (error) {
      if (isMissingSchemaError(error)) return res.status(200).json({ available: false });
      return res.status(500).json({ error: 'Could not load the check-in' });
    }
    arrival = (data?.arrival as Arrival) ?? null;
    rested = data?.status === 'rested';
  }

  // After a gap the welcome-back speaks instead: no questions about old steps.
  const { returning } = await getReturnState(db, ctx.userId);
  let followUp: FollowUp = null;
  if (!returning) {
    // A mission the person chose comes first; then yesterday's unreported step.
    const { data: mission } = await db.from('experiments').select('id, intention')
      .eq('user_id', ctx.userId).eq('status', 'planned')
      .or(`check_in_on.is.null,check_in_on.lte.${date}`)
      .order('check_in_on', { ascending: true, nullsFirst: false }).limit(1).maybeSingle();
    if (mission?.intention) {
      followUp = { kind: 'mission', id: mission.id, text: mission.intention };
    } else {
      const { data: yesterday } = await db.from('daily_sessions').select('id, morning_action')
        .eq('user_id', ctx.userId).eq('session_local_date', dayBefore(date))
        .in('status', ['morning_viewed', 'evening_active'])
        .is('evening_completed_at', null).is('practice_attempted', null)
        .maybeSingle();
      if (yesterday?.morning_action) followUp = { kind: 'yesterday', id: yesterday.id, text: stripMarkdown(yesterday.morning_action).trim() };
    }
  }

  return res.status(200).json({ available: true, arrival, rested, follow_up: followUp, returning });
}
