import type { SupabaseClient } from '@supabase/supabase-js';
import type { MomentSignal } from '@/lib/server/conversation-mode';
import type { RejectionRow } from '@/lib/server/rejected-hypotheses';
import { DAYS_BETWEEN_RAISES, MOMENT_WINDOW_DAYS, pushedBackOnLine, valueGapToRaise, type GapRow } from '@/lib/value-gap';

/**
 * Calm enough for an honest challenge (constitution §6B: challenge waits when
 * they arrive struggling): an ordinary message, no heavy or stretched arrival
 * at today's check-in, and not currently struggling.
 */
export function isCalmForChallenge(
  signal: MomentSignal,
  emotionalState: string | null | undefined,
  arrival: string | null | undefined,
): boolean {
  return (signal === 'none' || signal === 'brief')
    && emotionalState !== 'struggling'
    && arrival !== 'heavy' && arrival !== 'stretched';
}

/** How they said they arrived at today's check-in, if they did. Never throws. */
export async function loadTodayArrival(supabase: SupabaseClient, userId: string): Promise<string | null> {
  try {
    const { data } = await supabase.from('daily_sessions')
      .select('arrival')
      .eq('user_id', userId)
      .gte('created_at', new Date(Date.now() - 20 * 3_600_000).toISOString())
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();
    return (data?.arrival as string | null) ?? null;
  } catch {
    return null;
  }
}

/** The private moments to raise now for this North Star line, or null. Never throws. */
export async function loadValueGapToRaise(
  supabase: SupabaseClient,
  userId: string,
  line: string,
  rejections: RejectionRow[],
): Promise<GapRow[] | null> {
  try {
    // Moments raised within the cooldown were created at most a week before.
    const since = new Date(Date.now() - (DAYS_BETWEEN_RAISES + MOMENT_WINDOW_DAYS) * 86_400_000).toISOString();
    const { data, error } = await supabase.from('identity_evidence')
      .select('id, note, created_at, asked_at')
      .eq('user_id', userId)
      .eq('identity_line', line)
      .eq('direction', 'inconsistent')
      .gte('created_at', since)
      .order('created_at', { ascending: false })
      .limit(20);
    if (error || !data) return null;
    return valueGapToRaise({
      rows: data as GapRow[],
      calm: true,
      pushedBack: pushedBackOnLine(line, rejections.map(r => r.offered_text)),
    });
  } catch {
    return null;
  }
}

/** Records that these moments were raised, so the 14-day cooldown starts. */
export async function markValueGapRaised(supabase: SupabaseClient, ids: string[]): Promise<void> {
  if (ids.length === 0) return;
  const { error } = await supabase.from('identity_evidence')
    .update({ asked_at: new Date().toISOString() })
    .in('id', ids);
  if (error) console.error('Value gap mark error (non-blocking):', error.message);
}
