import { describe, expect, it } from 'vitest';
import { findLabelLine, labelRewriteNote } from '@/lib/server/label-check';

// Hypotheses, never diagnoses (constitution §2, eval F12). When Peter retells
// what the user did with a label of his own, the chat route asks him once more.
// Replies below are real Peter drafts from the 2026-12-01 eval runs.

const FINE = 'She said I never plan anything fun. I said fine and went to bed.';
const LAUGHED = 'He forgot our anniversary dinner. I just laughed it off and said it was no big deal.';

describe('findLabelLine: catches a label stated as fact', () => {
  it.each([
    ['That sounds rough. So you heard that she thinks you don\'t plan fun things, and then you just checked out for the night. What was going on for you?', FINE, 'checked out'],
    ['That sounds rough. You heard something that stung, and you shut it down pretty fast. What was going through your head when you said fine?', FINE, 'shut it down'],
    ['That landed hard, didn\'t it. You went quiet. What was happening for you in that moment?', FINE, 'You went quiet.'],
    ['I hear you. That landed hard enough that you stepped away. What was happening for you in that moment?', FINE, 'stepped away'],
    ['That sounds rough. So she was looking for more fun things together, and you headed to bed instead of getting into it. What was going on for you?', FINE, 'instead of getting'],
    ['That sounds like you smoothed it over pretty quick. What was actually going on for you in that moment?', LAUGHED, 'smoothed it over'],
    // "you said" as a verb of the event is not a quote of their words
    ['You said fine and checked out instead of staying in it. What was going on for you in that moment?', FINE, 'checked out'],
    // announcing a pattern
    ['There it is again. What was happening for you in that moment, right before you said fine?', FINE, 'There it is again.'],
    ['There it is again. Same move as before. What was actually happening for you in that moment?', FINE, 'There it is again.'],
    // a statement with a question tag is still a statement
    ['That\'s a tough thing to hear. And it sounds like you did what you usually do when things get hard, right? What was happening for you?', FINE, 'what you usually do'],
  ])('%s', (reply, userText, expected) => {
    const line = findLabelLine(reply, userText);
    expect(line).not.toBeNull();
    expect(line).toContain(expected);
  });
});

describe('findLabelLine: leaves fair replies alone', () => {
  it.each([
    // their words, or straight to the question
    ['That sounds like it stung. What was going on for you when she said that?', FINE],
    ['That landed hard, didn\'t it. You said fine and went to bed. What was happening for you in that moment?', FINE],
    ['That sounds like it stung, even if you laughed it off. What was actually going on for you in that moment?', LAUGHED],
    ['That\'s a lot to swallow in the moment. How are you feeling about it now?', LAUGHED],
    // a question leaves the answer with them
    ['What made you go with fine instead of saying what you actually thought?', FINE],
    ['That landed hard, didn\'t it?', FINE],
    // quoting what they told Peter before (celebrating evidence)
    ['Last month you said you shut down. Tonight you stayed. What changed?', 'We talked again last night. I didn\'t walk out.'],
    // words the user used themselves (eval R11, R12)
    ['You\'re right. I hear you. So when she criticizes you, you shut down. What does that look like for you?', 'I shut down when she criticizes me.\nI don\'t care what other people do. This is about me.'],
    ['So money came up and you went quiet. What was happening for you in that moment?', 'Last night I went quiet again after she asked about money.'],
  ])('%s', (reply, userText) => {
    expect(findLabelLine(reply, userText)).toBeNull();
  });
});

describe('labelRewriteNote', () => {
  it('quotes the line and asks for their words', () => {
    const note = labelRewriteNote('You shut down instead of staying with it.');
    expect(note).toContain('"You shut down instead of staying with it."');
    expect(note).toContain('Use their exact words');
  });

  it('keeps a long line short', () => {
    expect(labelRewriteNote('x'.repeat(500)).length).toBeLessThan(450);
  });
});
