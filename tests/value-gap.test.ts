import { describe, expect, it } from 'vitest';
import { buildValueGapBlock, pushedBackOnLine, valueGapToRaise, type GapRow } from '@/lib/value-gap';
import { isCalmForChallenge } from '@/lib/server/value-gap';
import { identityAskState } from '@/lib/identity';

// The honest challenge (constitution v1.2 §5): a gap between the user's OWN
// stated value and what they told Peter they did, raised once, kindly, when
// they are calm, at most every 14 days, never after they pushed back.

const DAY = 86_400_000;
const NOW = Date.parse('2026-12-01T20:00:00Z');
const ago = (days: number) => new Date(NOW - days * DAY).toISOString();
const row = (id: string, createdDaysAgo: number, askedDaysAgo: number | null = null, note = `moment ${id}`): GapRow =>
  ({ id, note, created_at: ago(createdDaysAgo), asked_at: askedDaysAgo === null ? null : ago(askedDaysAgo) });
const raise = (rows: GapRow[], opts: { calm?: boolean; pushedBack?: boolean } = {}) =>
  valueGapToRaise({ rows, calm: opts.calm ?? true, pushedBack: opts.pushedBack ?? false, now: NOW });

describe('valueGapToRaise', () => {
  it('raises two fresh moments from this week, oldest first', () => {
    expect(raise([row('b', 1), row('a', 3)])?.map(r => r.id)).toEqual(['a', 'b']);
  });

  it('one slip is not a gap', () => {
    expect(raise([row('a', 1)])).toBeNull();
  });

  it('only counts the last 7 days', () => {
    expect(raise([row('a', 1), row('old', 9)])).toBeNull();
  });

  it('waits when they are not calm', () => {
    expect(raise([row('a', 1), row('b', 2)], { calm: false })).toBeNull();
  });

  it('never raises a goal they pushed back on', () => {
    expect(raise([row('a', 1), row('b', 2)], { pushedBack: true })).toBeNull();
  });

  it('waits 14 days after raising it', () => {
    expect(raise([row('x', 10, 5), row('y', 9, 5), row('a', 2), row('b', 1)])).toBeNull();
  });

  it('after the cooldown, comes back only with new moments', () => {
    expect(raise([row('x', 20, 15), row('y', 19, 15), row('a', 2), row('b', 1)])?.map(r => r.id)).toEqual(['a', 'b']);
    expect(raise([row('x', 20, 15), row('y', 19, 15), row('a', 2)])).toBeNull();
  });

  it('skips empty notes and keeps at most the three latest', () => {
    const rows = [row('a', 6), row('b', 5), row('c', 4), row('d', 3), row('e', 2, null, '  ')];
    expect(raise(rows)?.map(r => r.id)).toEqual(['b', 'c', 'd']);
  });
});

describe('pushedBackOnLine', () => {
  it('matches a pushback on what Peter said about this goal', () => {
    const offered = ["You told me you want to be a dad who's actually there. This week the phone came to dinner. What's going on?"];
    expect(pushedBackOnLine("A dad who's actually there.", offered)).toBe(true);
    expect(pushedBackOnLine("a dad who's actually there", ['Maybe you need space before talking?', null])).toBe(false);
  });
});

describe('isCalmForChallenge', () => {
  it.each([
    ['none', null, null, true],
    ['brief', 'neutral', 'steady', true],
    ['none', 'struggling', null, false],
    ['none', null, 'heavy', false],
    ['none', null, 'stretched', false],
    ['heavy_feeling', null, null, false],
    ['depleted', null, null, false],
    ['pushback', null, null, false],
    ['self_discovery', null, null, false],
  ] as const)('%s / %s / %s → %s', (signal, state, arrival, calm) => {
    expect(isCalmForChallenge(signal, state, arrival)).toBe(calm);
  });
});

describe('buildValueGapBlock', () => {
  const block = buildValueGapBlock("a dad who's actually there", ['my phone came to dinner', 'was on my phone at dinner again']);

  it('uses their words and leaves every answer open', () => {
    expect(block).toContain('"a dad who\'s actually there"');
    expect(block).toContain('"my phone came to dinner" and "was on my phone at dinner again"');
    expect(block).toMatch(/recommit.*in the way.*not fit anymore/);
    expect(block).toContain('No guilt');
    expect(block).not.toContain('—');
  });
});

describe('identityAskState', () => {
  it('raising a value gap does not delay the identity question', () => {
    const steps = [1, 2, 3].map(d => ({ direction: 'consistent' as const, evidence_type: 'experiment', created_at: ago(d) }));
    const gapRaised = { direction: 'inconsistent' as const, evidence_type: 'reflection', created_at: ago(1), asked_at: ago(0.5) };
    expect(identityAskState([...steps, gapRaised], NOW).shouldAsk).toBe(true);
  });
});
