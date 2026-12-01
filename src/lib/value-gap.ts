// value-gap.ts — the honest challenge (constitution v1.2 §5: challenge a gap
// between the user's OWN stated value and their behavior, once, kindly, when
// they can hear it, leaving every answer open). Pure logic.
//
// The moments come from what the user told Peter in evening reflections,
// saved privately in their words as `identity_evidence` rows with
// direction 'inconsistent'. Peter raises the gap only when there are at least
// two fresh moments this week, they are calm, it has not been raised for this
// goal in two weeks, and they have not pushed back on it (Chris, 2026-12-01).

export const MIN_MOMENTS = 2;
export const MOMENT_WINDOW_DAYS = 7;
export const DAYS_BETWEEN_RAISES = 14;
const DAY = 86_400_000;

export type GapRow = {
  id: string;
  note: string | null;
  created_at: string;
  asked_at: string | null;
};

/**
 * The moments to raise now, oldest first, or null when Peter should not
 * raise the gap. Only moments since the last time it was raised count, so
 * Peter comes back to a goal only with new evidence. `now` is injectable.
 */
export function valueGapToRaise(
  { rows, calm, pushedBack, now = Date.now() }: { rows: GapRow[]; calm: boolean; pushedBack: boolean; now?: number },
): GapRow[] | null {
  if (!calm || pushedBack) return null;
  const lastRaised = rows.reduce((latest, r) => Math.max(latest, r.asked_at ? Date.parse(r.asked_at) : 0), 0);
  if (lastRaised && now - lastRaised < DAYS_BETWEEN_RAISES * DAY) return null;
  const fresh = rows
    .filter(r => r.note?.trim() && !r.asked_at)
    .filter(r => {
      const at = Date.parse(r.created_at);
      return at > lastRaised && now - at <= MOMENT_WINDOW_DAYS * DAY;
    })
    .sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at));
  return fresh.length >= MIN_MOMENTS ? fresh.slice(-3) : null;
}

/** Whether a pushback the user gave was about this goal (Peter quoted it). */
export function pushedBackOnLine(line: string, offeredTexts: Array<string | null | undefined>): boolean {
  const needle = line.trim().toLowerCase().replace(/[.!]+$/, '');
  return Boolean(needle) && offeredTexts.some(t => (t ?? '').toLowerCase().includes(needle));
}

/**
 * Prompt block for the one reply that raises the gap. Replaces the usual
 * North Star note ("never quote this") for that reply only.
 */
export function buildValueGapBlock(line: string, notes: string[]): string {
  const said = notes.map(n => `"${n.trim().replace(/"/g, "'").slice(0, 160)}"`).join(' and ');
  return `\n\nThis person is becoming: "${line}" (their own confirmed words).`
    + `\n\nTHIS REPLY: HONEST CHALLENGE. They told you they want to be "${line}". This week they told you, in their words: ${said}. `
    + 'They are calm and this has not come up lately, so this is the moment, before any other question tonight. Your reply does three things, in this order: '
    + '(1) one short warm line about what they just said, taking it at face value; '
    + '(2) the gap, in their words: "You told me you want to be [their words]. This week [what they told you]."; '
    + '(3) one open question: "What\'s going on there, or has something changed?" '
    + 'Leave every answer open: they may want to recommit, something may be in the way, or the goal may not fit anymore. '
    + 'No guilt, no "you said you\'d", no doubting what they just told you, no values of your own, no lecture. If they push back, drop it for good and listen. '
    + 'This is the one time tonight you bring up what they told you before; every other rule still applies.';
}
