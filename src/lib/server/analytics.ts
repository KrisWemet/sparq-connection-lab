import type { SupabaseClient } from '@supabase/supabase-js';

export async function trackEvent(
  supabase: SupabaseClient,
  userId: string,
  eventName: string,
  eventProps: Record<string, unknown> = {}
): Promise<void> {
  try {
    await supabase.from('analytics_events').insert({
      user_id: userId,
      event_name: eventName,
      event_props: eventProps,
    });
  } catch {
    // Best-effort tracking; never block product flow.
  }
}

/**
 * Event props for the short version of the daily practice (a busy-day path).
 * Aggregate metrics only: a flag and how many seconds it took, clamped to an
 * hour so a tab left open overnight can't skew the median.
 */
export function shortVersionProps(shortVersion: unknown, seconds: unknown): Record<string, unknown> {
  if (shortVersion !== true) return {};
  const s = Number(seconds);
  return {
    short_version: true,
    ...(Number.isFinite(s) && s >= 0 ? { short_seconds: Math.min(Math.round(s), 3600) } : {}),
  };
}
