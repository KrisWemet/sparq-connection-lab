/**
 * Hypotheses, never diagnoses (constitution §2, eval automatic fail F12).
 *
 * With background memories in his prompt, Peter sometimes retells what the
 * user did with a label of his own: "you checked out", "you shut down instead
 * of staying". Six prompt wordings tried on 2026-12-01 left it at about 1 in 5
 * replies, so the chat route checks each reply and asks Peter once more when
 * one slips through (Chris, 2026-12-01).
 *
 * Phrase list only: new wordings get past it. Questions, lines quoting the
 * user ("you said…"), and words the user used themselves are left alone.
 */

type Label = { phrase: RegExp; userUsed: RegExp };

const LABELS: Label[] = [
  { phrase: /\bshut(ting)? (it |things |them )?down\b/i, userUsed: /\bshut/i },
  { phrase: /\bcheck(ed|ing)? out\b/i, userUsed: /\bcheck(ed|ing)? out\b/i },
  { phrase: /\b(went|go|going|gone) quiet\b/i, userUsed: /\bquiet\b/i },
  { phrase: /\b(stepp?(ed|ing)?|pull(ed|ing)?) (away|back)\b/i, userUsed: /\b(step|pull)/i },
  { phrase: /\bwithdr(ew|awn|awing)\b/i, userUsed: /\bwithdr/i },
  { phrase: /\bclos(ed|ing) (off|the door)\b/i, userUsed: /\bclos/i },
  { phrase: /\bsmooth(ed|ing)? (it|things) over\b/i, userUsed: /\bsmooth/i },
  { phrase: /\bbrush(ed|ing)? it off\b/i, userUsed: /\bbrush/i },
  { phrase: /\bavoid(ed|ing)? (it|that|her|him|them)\b/i, userUsed: /\bavoid/i },
  { phrase: /\binstead of (staying|saying|telling|talking|showing|getting|being)\b/i, userUsed: /\binstead\b/i },
  // Announcing a pattern as fact.
  { phrase: /\bthere it is\b/i, userUsed: /\bthere it is\b/i },
  { phrase: /\bsame move\b/i, userUsed: /\bsame move\b/i },
  { phrase: /\b(what|like) you (usually|always) do\b/i, userUsed: /\b(usually|always) do\b/i },
];

// "Last month you said you shut down" quotes them; "you said fine and checked out" does not.
const QUOTES_THEM = /\byou (said|told me|wrote)( that)? (you|it|this|"|')|\b(you called it|in your words)\b/i;
// "You did what you usually do, right?" is a statement with a question tag.
const TAG_QUESTION = /,?\s*(right|huh|yeah|didn'?t you|don'?t you|isn'?t it|wasn'?t it)\?$/i;

/** The first line where Peter labels what the user did, or null. */
export function findLabelLine(reply: string, userText: string): string | null {
  for (const raw of reply.split(/(?<=[.!?])\s+/)) {
    const line = raw.trim();
    if (!line || (line.endsWith('?') && !TAG_QUESTION.test(line)) || QUOTES_THEM.test(line)) continue;
    if (LABELS.some(l => l.phrase.test(line) && !l.userUsed.test(userText))) return line;
  }
  return null;
}

/** Appended to the system prompt for the one retry. */
export function labelRewriteNote(line: string): string {
  return `\n\nREWRITE: Your first draft said: "${line.slice(0, 200)}" That puts a word of your own on what they did. Write your reply again without it. Use their exact words or skip retelling what happened, then ask your question. Every other rule still applies.`;
}
