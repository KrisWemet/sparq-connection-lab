/**
 * Peter's morning check-in — authored lines (proposal 2026-12-01, decision 3:
 * lines we write, not AI-generated, so there is no new prompt to evaluate).
 * Language framework: fourth-grade reading level, at most three choices,
 * always a way to skip, no guilt, no labels, no claims of Peter's feelings.
 */
export type Arrival = 'steady' | 'stretched' | 'heavy';

export const ARRIVAL_CHOICES: ReadonlyArray<{ value: Arrival; label: string }> = [
  { value: 'steady', label: 'Pretty steady' },
  { value: 'stretched', label: 'Stretched thin' },
  { value: 'heavy', label: 'It’s a heavy day' },
];

/** Quote a step with exactly one full stop: “Pause before replying.” */
function quoted(text: string): string {
  const t = text.trim();
  return `“${t}${/[.!?]$/.test(t) ? '' : '.'}”`;
}

export const CHECKIN_COPY = {
  eyebrow: 'Before we begin',
  question: 'How are you arriving today?',
  skip: 'Skip for now',

  heavyLine: 'Thank you for telling me. Nothing is due today.',
  heavyAsk: 'Want one slow breath together, or would you rather just rest?',
  breathe: 'One slow breath',
  rest: 'Just rest',
  breatheIn: 'Breathe in…',
  breatheOut: '…and out.',
  afterBreath: 'That’s enough for now. Rest, or carry on when you’re ready.',
  helpNow: 'If you need someone right now, Help Now is here.',
  rested: 'Rest is a full answer today. Your practice will be here tomorrow.',
  practiceAnyway: 'Do today’s practice anyway',

  stretchedLine: 'Busy day. Want the short version? Same step, fewer words.',
  shortVersion: 'Short version',
  fullPractice: 'Full practice',

  yesterdayAsk: (step: string) => `Yesterday’s step was: ${quoted(step)} How did it go?`,
  missionAsk: (mission: string) => `You chose to try: ${quoted(mission)} How did it go?`,
  tried: 'I tried it',
  notThisTime: 'Not this time',
  notYetMission: 'Not yet, keep it',
  triedPrompt: 'What happened? (optional)',
  notPrompt: 'That’s useful to know. What got in the way? (optional)',
  save: 'Save',
  skipNote: 'Skip',
  thanks: 'Thanks. That helps me know what fits.',
} as const;
