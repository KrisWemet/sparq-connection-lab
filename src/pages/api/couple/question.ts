import type { NextApiRequest, NextApiResponse } from 'next';
import type { SupabaseClient } from '@supabase/supabase-js';
import { getAuthedContext } from '@/lib/server/supabase-auth';
import { trackEvent } from '@/lib/server/analytics';
import { hashString } from '@/lib/server/playful-connection';
import { isCheckViolation, isMissingSchemaError } from '@/lib/server/schema-fallback';
import { COUPLE_QUESTIONS, type CoupleQuestion } from '@/data/couple-questions';

/**
 * "Same question, two answers" (Open together). One question a day per
 * linked couple, answered privately. A partner's answer is returned only
 * when BOTH chose Open together — enforced by RLS on couple_answers
 * (migration 20261201120000), never by this route. The only signal about a
 * partner before that is the waiting note, which exists only after the
 * partner tapped Open together themselves (constitution §8).
 *
 * GET  ?date=YYYY-MM-DD[&history=1] → today's question + state
 * POST { date, body?, open_together? } → save my answer / open it / take it back
 */

type AnswerRow = {
  author_id: string;
  date_key: string;
  prompt_id: string;
  body: string;
  open_together: boolean;
};

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/** The person's local date, within two days of the server's (time zones). */
function parseDate(value: unknown): string | null {
  if (typeof value !== 'string' || !DATE_RE.test(value)) return null;
  const t = Date.parse(`${value}T00:00:00Z`);
  if (!Number.isFinite(t) || Math.abs(t - Date.now()) > 2 * 864e5) return null;
  return value;
}

function questionFor(space: string, date: string): CoupleQuestion {
  return COUPLE_QUESTIONS[hashString(`${space}:${date}`) % COUPLE_QUESTIONS.length];
}

function questionById(id: string): CoupleQuestion | null {
  return COUPLE_QUESTIONS.find(q => q.id === id) ?? null;
}

async function loadState(
  supabase: SupabaseClient,
  userId: string,
  space: string,
  date: string,
  withHistory: boolean,
) {
  // RLS returns my rows, plus my partner's only where both of us opened.
  const since = new Date(Date.parse(`${date}T00:00:00Z`) - 30 * 864e5).toISOString().slice(0, 10);
  const { data, error } = await supabase
    .from('couple_answers')
    .select('author_id, date_key, prompt_id, body, open_together')
    .eq('couple_space_id', space)
    .gte('date_key', withHistory ? since : date)
    .lte('date_key', date)
    .order('date_key', { ascending: false });
  if (error) return { error };

  const rows = (data || []) as AnswerRow[];
  const today = rows.filter(r => r.date_key === date);
  const mine = today.find(r => r.author_id === userId) ?? null;
  const theirs = today.find(r => r.author_id !== userId) ?? null;
  const question = (mine && questionById(mine.prompt_id)) || questionFor(space, date);

  let partnerWaiting = false;
  if (!theirs) {
    const { data: waiting } = await supabase.rpc('couple_partner_waiting', { p_space: space, p_date: date });
    partnerWaiting = waiting === true;
  }

  const history = withHistory
    ? Array.from(new Set(rows.map(r => r.date_key)))
        .filter(d => d !== date)
        .map(d => {
          const pair = rows.filter(r => r.date_key === d);
          const m = pair.find(r => r.author_id === userId);
          const t = pair.find(r => r.author_id !== userId);
          if (!m || !t) return null; // a partner row is visible only once both opened
          return { date: d, prompt: questionById(m.prompt_id)?.prompt ?? '', mine: m.body, theirs: t.body };
        })
        .filter(Boolean)
        .slice(0, 10)
    : undefined;

  return {
    state: {
      linked: true,
      available: true,
      date,
      question,
      mine: mine ? { body: mine.body, open_together: mine.open_together } : null,
      partner_waiting: partnerWaiting,
      opened: mine && theirs ? { mine: mine.body, theirs: theirs.body } : null,
      ...(history ? { history } : {}),
    },
  };
}

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'GET' && req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const ctx = await getAuthedContext(req);
  if (!ctx) return res.status(401).json({ error: 'Unauthorized' });

  // Only a mutual partner link produces a space (verified in SQL).
  const { data: spaceId } = await ctx.supabase.rpc('ensure_couple_space');
  const space = typeof spaceId === 'string' ? spaceId : null;
  if (!space) return res.status(200).json({ linked: false });

  const date = parseDate(req.method === 'GET' ? req.query.date : req.body?.date);
  if (!date) return res.status(400).json({ error: 'A valid date is required' });

  if (req.method === 'POST') {
    const { body, open_together } = (req.body || {}) as { body?: unknown; open_together?: unknown };
    const text = typeof body === 'string' ? body.trim().slice(0, 1000) : null;
    const open = typeof open_together === 'boolean' ? open_together : null;
    if (text === '' || (text === null && open === null)) {
      return res.status(400).json({ error: 'Some words or an open choice are required' });
    }

    const { data: existing, error: readError } = await ctx.supabase
      .from('couple_answers')
      .select('prompt_id, open_together')
      .eq('couple_space_id', space)
      .eq('date_key', date)
      .eq('author_id', ctx.userId)
      .maybeSingle();
    if (readError) {
      if (isMissingSchemaError(readError)) return res.status(200).json({ linked: true, available: false });
      return res.status(500).json({ error: 'Could not save that' });
    }
    if (!existing && text === null) return res.status(404).json({ error: 'Write your answer first' });

    const write = existing
      ? ctx.supabase
          .from('couple_answers')
          .update({ ...(text !== null ? { body: text } : {}), ...(open !== null ? { open_together: open } : {}) })
          .eq('couple_space_id', space)
          .eq('date_key', date)
          .eq('author_id', ctx.userId)
      : ctx.supabase.from('couple_answers').insert({
          couple_space_id: space,
          date_key: date,
          prompt_id: questionFor(space, date).id,
          author_id: ctx.userId,
          body: text,
          open_together: open ?? false,
        });
    const { error: writeError } = await write;
    if (writeError) {
      if (isCheckViolation(writeError)) {
        return res.status(409).json({ error: 'You both opened this one, so it can’t be changed now.' });
      }
      return res.status(500).json({ error: 'Could not save that' });
    }

    // Aggregate events only: never the words.
    if (text !== null) trackEvent(ctx.supabase, ctx.userId, 'couple_answer_saved', {});
    if (open === true && !existing?.open_together) trackEvent(ctx.supabase, ctx.userId, 'couple_answer_opened', {});
    if (open === false && existing?.open_together) trackEvent(ctx.supabase, ctx.userId, 'couple_answer_withdrawn', {});
  }

  const result = await loadState(ctx.supabase, ctx.userId, space, date, req.query.history === '1');
  if (result.error) {
    if (isMissingSchemaError(result.error)) return res.status(200).json({ linked: true, available: false });
    return res.status(500).json({ error: 'Could not load today’s question' });
  }
  if (req.method === 'POST' && req.body?.open_together === true && result.state.opened) {
    trackEvent(ctx.supabase, ctx.userId, 'couple_answers_revealed', {});
  }
  return res.status(200).json(result.state);
}
