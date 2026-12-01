// north-star.ts — single owner of North Star ladder state (spec §4).
// Deep Why laddering (constitution v1.2 §5B, Chris 2026-10-01): seven
// askings of "Why is that important to you?", user can stop at any layer. All functions fail-soft — a ladder failure
// must always degrade to a normal evening check-in, never a broken evening.

import { deepWhyLayersFromTranscript, saveDeepWhyChain } from '@/lib/server/reasons';
import type { SupabaseClient } from '@supabase/supabase-js';
import { withSchemaFallback } from '@/lib/server/schema-fallback';

export interface NorthStarRow {
  id: string;
  status: 'seeded' | 'laddering' | 'active' | 'retired' | 'declined' | 'set_down';
  seed_text: string | null;
  line: string | null;
  proposed_line: string | null;
  attempt_count: number;
  needs_reladder: boolean;
  last_attempt_at: string | null;
  /** When they set it down for now (eval L2). Kept while a later offer of new words runs. */
  set_down_at?: string | null;
}

/** After they set a North Star down, Peter may offer new words once, this many days later (Chris, 2026-12-01). */
export const OFFER_NEW_WORDS_AFTER_DAYS = 21;
const ROW_COLUMNS = 'id, status, seed_text, line, proposed_line, attempt_count, needs_reladder, last_attempt_at';

export interface NorthStarState {
  row: NorthStarRow | null;
  shouldLadderTonight: boolean;
  isReladder: boolean;
}

const MARKER_PROPOSED = /\[\[NORTH_STAR_PROPOSED:\s*([^\]]+?)\s*\]\]/;
const MARKER_CONFIRMED = /\[\[NORTH_STAR_CONFIRMED\]\]/;
const MARKER_DEFERRED = /\[\[NORTH_STAR_DEFERRED\]\]/;
const STRIP_ALL_MARKERS = /\s*\[\[NORTH_STAR[^\]]*\]\]\s*/g;

/** Fetch the current non-retired row (at most one by construction). */
async function getCurrentRow(
  supabase: SupabaseClient,
  userId: string,
): Promise<NorthStarRow | null> {
  // set_down_at arrives with migration 20261201160000; read without it before then.
  const query = (columns: string) => supabase
    .from('north_stars')
    .select(columns)
    .eq('user_id', userId)
    .neq('status', 'retired')
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();
  const { data } = await withSchemaFallback<unknown>(() => query(`${ROW_COLUMNS}, set_down_at`), () => query(ROW_COLUMNS));
  return (data as NorthStarRow) || null;
}

/**
 * Lazy seed (spec §4): derive seed_text from the user's own onboarding words
 * (psychological_profile.freeTextAnswers — persisted by deriveProfile) and
 * insert a 'seeded' row. Idempotent; null seed is valid (ladder opens
 * without the callback).
 */
async function seedNorthStar(
  supabase: SupabaseClient,
  userId: string,
): Promise<NorthStarRow | null> {
  try {
    let seed: string | null = null;
    const { data: profile } = await supabase
      .from('profiles')
      .select('psychological_profile')
      .eq('id', userId)
      .maybeSingle();
    const freeText = profile?.psychological_profile?.freeTextAnswers;
    if (freeText && typeof freeText === 'object') {
      const answers = Object.values(freeText).filter(
        (v): v is string => typeof v === 'string' && v.trim().length >= 12,
      );
      // Longest answer = richest stated reason (deterministic)
      seed = answers.sort((a, b) => b.length - a.length)[0]?.trim().slice(0, 240) ?? null;
    }
    const { data } = await supabase
      .from('north_stars')
      .insert({ user_id: userId, status: 'seeded', seed_text: seed })
      .select('id, status, seed_text, line, proposed_line, attempt_count, needs_reladder, last_attempt_at')
      .single();
    return (data as NorthStarRow) || null;
  } catch {
    return null;
  }
}

/**
 * Eligibility (spec §4): ladder tonight when
 *  (continuation) status is 'laddering' — mid-ladder conversation; OR
 *  (a) first capture: day 2–4, no active/declined row, attempt_count < 3,
 *      last attempt ≥ 2 days ago; OR
 *  (b) re-ladder: active row with needs_reladder = true (cooldown + cap apply).
 * Privacy (can_personalize) is gated by the CALLER (chat.ts already checks).
 * Day source of truth: client-supplied eveningContext.day (consistent with
 * the existing evening path; daily_sessions idempotency bounds abuse).
 */
export async function getNorthStarState(
  supabase: SupabaseClient,
  userId: string,
  eveningDay: number,
): Promise<NorthStarState> {
  try {
    let row = await getCurrentRow(supabase, userId);

    if (row?.status === 'laddering') {
      // Mid-ladder continuation — but guard against abandonment: a 'laddering'
      // row whose last attempt is >1 day old means the user closed the app
      // mid-conversation. Treat as deferred (graceful, honors cooldown intent)
      // instead of reopening every evening forever.
      const last = row.last_attempt_at ? new Date(row.last_attempt_at).getTime() : 0;
      if (Date.now() - last > 86400000) {
        await supabase.from('north_stars').update({
          status: row.set_down_at ? 'set_down' : row.needs_reladder ? 'active' : (row.attempt_count >= 3 ? 'declined' : 'seeded'),
          proposed_line: null,
        }).eq('id', row.id);
        return { row, shouldLadderTonight: false, isReladder: false };
      }
      return { row, shouldLadderTonight: true, isReladder: row.needs_reladder };
    }
    if (row?.status === 'set_down') {
      // They set it down for now. A few weeks later, offer new words once;
      // the attempt count records that the offer was made, so "not now"
      // is final.
      const since = row.set_down_at ? Date.parse(row.set_down_at) : 0;
      const ready = row.attempt_count === 0 && since > 0 && Date.now() - since >= OFFER_NEW_WORDS_AFTER_DAYS * 86400000;
      return { row, shouldLadderTonight: ready, isReladder: ready };
    }
    if (row?.status === 'active' && row.needs_reladder) {
      // Re-ladder eligibility (b) — same courtesy rules as first capture:
      // attempt cap and 2-day cooldown, so a deferred re-ladder retries
      // "on a later evening", never nightly (spec deflection decision).
      if (row.attempt_count >= 3) {
        await supabase.from('north_stars')
          .update({ needs_reladder: false }).eq('id', row.id); // give up; old line stays active
        return { row, shouldLadderTonight: false, isReladder: false };
      }
      const last = row.last_attempt_at ? new Date(row.last_attempt_at).getTime() : 0;
      if (last && Date.now() - last < 2 * 86400000) {
        return { row, shouldLadderTonight: false, isReladder: false };
      }
      return { row, shouldLadderTonight: true, isReladder: true };
    }
    if (row?.status === 'active' || row?.status === 'declined') {
      return { row, shouldLadderTonight: false, isReladder: false };
    }

    // First-capture path
    if (eveningDay < 2 || eveningDay > 4) {
      return { row, shouldLadderTonight: false, isReladder: false };
    }
    if (!row) {
      row = await seedNorthStar(supabase, userId); // lazy seed (spec §4)
    }
    if (!row) return { row: null, shouldLadderTonight: false, isReladder: false };
    if (row.attempt_count >= 3) {
      await supabase.from('north_stars').update({ status: 'declined' }).eq('id', row.id);
      return { row, shouldLadderTonight: false, isReladder: false };
    }
    const last = row.last_attempt_at ? new Date(row.last_attempt_at).getTime() : 0;
    if (Date.now() - last < 2 * 86400000) {
      return { row, shouldLadderTonight: false, isReladder: false };
    }
    return { row, shouldLadderTonight: true, isReladder: false };
  } catch {
    return { row: null, shouldLadderTonight: false, isReladder: false };
  }
}

/**
 * The evening system-prompt replacement for ladder turns (spec §2 + §4).
 * Seven Layers of Why (constitution v1.2 §5B): ask "Why is that important to
 * you?" seven times, each about the previous answer. The user can stop at
 * any layer. Fourth-grade level.
 */
export function buildLadderPromptBlock(
  state: NorthStarState,
  turnNumber: number,
  day: number,
): string {
  const row = state.row;
  const opening = row?.set_down_at
    ? `A few weeks ago they set down their old words for who they want to become ("${row.line ?? ''}"). Tonight Sparq offers, once, to find new words. If they want to, ladder as below, starting from what matters to them now.`
    : state.isReladder
    ? `At their graduation they told you their "becoming" line ("${row?.line ?? ''}") might be shifting. Tonight, gently ask what feels true now.`
    : row?.seed_text
      ? `When you first met, they said they wanted: "${row.seed_text}". Tonight, after warmly receiving their reflection, get genuinely curious: ask why that is important to them.`
      : `Tonight, after warmly receiving their reflection, get genuinely curious about what they're really here for: ask what they're hoping changes, then ask why that is important to them.`;

  // Seven askings + distill + confirm (+ one adjustment) fit inside turn 10.
  const hardClose = turnNumber >= 11
    ? `\nThis conversation has gone long. Warmly wrap up NOW: thank them, no more questions, end with [[NORTH_STAR_DEFERRED]].`
    : '';

  // The one offer after a set-down goes last so the laddering rules don't bury it.
  const offerOnce = row?.set_down_at
    ? `\n\nTHIS REPLY, IF YOU HAVE NOT OFFERED YET IN THIS CONVERSATION: say one warm line about what they just told you, then ask only this, in your own simple words: "A while back you set down '${row.line ?? ''}'. Would you like to find new words for who you want to become, or leave it for now?" No other question in this reply. If they say not now, or anything like it, let it go completely, continue as a normal evening reflection, and end that message with [[NORTH_STAR_DEFERRED]].`
    : '';

  return `\n\nTONIGHT'S SPECIAL FOCUS (Day ${day}: values conversation, woven into the evening check-in):
${opening}

How to ladder: the Seven Layers of Why (one layer per reply, seven layers in all):
- Each reply: reflect a few of their own words back warmly, then ask ONE question: "Why is that important to you?" Always ask it about the answer they just gave. Small variations are fine ("And why is that important to you?"), but keep the question.
- Ask it seven times in total. Do not stop early just because an answer sounds emotional. The deepest layers are often the ones that matter most. If they have answered every layer so far, you have asked ${Math.min(Math.max(turnNumber - 1, 0), 7)} of 7 before this reply.
- It is an offer, never an interrogation. If they say "I don't know", "that's enough", or want to stop, stop asking right away and go to the distill step with what they have shared.
- After the seventh answer (or when they stop): distill the deepest answer into one warm identity sentence in THEIR language, "So it sounds like you're becoming someone who ___." Ask "Did I get that right?" and end that message with the hidden line [[NORTH_STAR_PROPOSED: someone who ___]].
- If they confirm (yes / that's it / exactly): respond warmly, bridge into one short normal reflection question about their day, and end the message with [[NORTH_STAR_CONFIRMED]].
- If they adjust your wording: re-distill ONCE using their adjustment, end with a new [[NORTH_STAR_PROPOSED: ...]].
- If they deflect twice in a row (change the subject, joke it away, or say they'd rather not): let it go completely with warmth ("That's okay: it'll come when it comes"), continue as a normal evening reflection, and end that message with [[NORTH_STAR_DEFERRED]].
- The hidden [[...]] lines are for the system, not the user. Always place them at the very end of the message.${hardClose}${offerOnce}`;
}

export interface LadderTurnResult {
  visibleMessage: string;
  ladderOpen: boolean;
}

/**
 * Parse markers from RAW LLM output (before stripMarkdown — spec §4), advance
 * state, return the marker-stripped message. canStoreTranscript=false ⇒ state
 * advances via status/markers only; transcript never written (spec §7).
 */
export async function processLadderTurn(
  supabase: SupabaseClient,
  userId: string,
  state: NorthStarState,
  rawOutput: string,
  userMessage: string,
  canStoreTranscript: boolean,
  turnNumber: number,
): Promise<LadderTurnResult> {
  // Collapse only horizontal runs — \n\n paragraph breaks must survive
  const visibleMessage = rawOutput
    .replace(STRIP_ALL_MARKERS, ' ')
    .replace(/ {2,}/g, ' ')
    .trim();
  try {
    let row = state.row;
    if (!row) return { visibleMessage, ladderOpen: false };

    // DETERMINISTIC hard cap (spec §4 safety net): at turn >= 12 the ladder
    // closes regardless of what the LLM emitted. Without this, one
    // marker-less wrap-up strands ladder_active=true and the client can
    // never set canCompleteDay — streak loss from a disobedient LLM turn.
    const forceClose = turnNumber >= 12;

    // First ladder turn: open the attempt. Re-ladders ALSO move through
    // 'laddering' (line preserved on the row; needs_reladder stays true as
    // the re-ladder flag) so continuation works identically for both paths
    // and eligibility (b)'s cooldown can't kill a mid-conversation ladder.
    if (row.status === 'seeded' || row.status === 'set_down' || (row.status === 'active' && row.needs_reladder)) {
      // The one offer after a set-down runs as a re-ladder (needs_reladder),
      // so a confirmed new line retires the old row instead of overwriting it.
      const fromSetDown = row.status === 'set_down';
      await supabase
        .from('north_stars')
        .update({
          ...(fromSetDown ? { needs_reladder: true } : {}),
          status: 'laddering',
          attempt_count: row.attempt_count + 1,
          last_attempt_at: new Date().toISOString(),
          // Each attempt starts a fresh transcript, so a Deep Why is never
          // built from an earlier, deferred conversation.
          ladder_transcript: [],
        })
        .eq('id', row.id);
      row = { ...row, status: 'laddering', attempt_count: row.attempt_count + 1, needs_reladder: row.needs_reladder || fromSetDown };
    }

    if (canStoreTranscript) {
      const { data: cur } = await supabase
        .from('north_stars').select('ladder_transcript').eq('id', row.id).maybeSingle();
      const transcript = Array.isArray(cur?.ladder_transcript) ? cur.ladder_transcript : [];
      transcript.push({ role: 'user', content: userMessage.slice(0, 500) });
      transcript.push({ role: 'assistant', content: visibleMessage.slice(0, 500) });
      // Marks the end of the why-layers: answers after this are confirmations
      // or wording tweaks, never layers (Deep Why, §5B).
      if (MARKER_PROPOSED.test(rawOutput)) transcript.push({ role: 'system', content: 'proposed' });
      await supabase.from('north_stars')
        .update({ ladder_transcript: transcript }).eq('id', row.id);
    }

    const proposed = rawOutput.match(MARKER_PROPOSED);
    if (proposed && !forceClose) {
      await supabase.from('north_stars')
        .update({ proposed_line: proposed[1].slice(0, 300) }).eq('id', row.id);
      return { visibleMessage, ladderOpen: true };
    }

    if (MARKER_CONFIRMED.test(rawOutput)) {
      const { data: cur } = await supabase
        .from('north_stars').select('proposed_line, ladder_transcript').eq('id', row.id).maybeSingle();
      const line = cur?.proposed_line || null;
      if (line) {
        let activeId = row.id;
        if (state.isReladder && row.line) {
          // retire-and-replace (spec §2): old row keeps history
          await supabase.from('north_stars')
            .update({ status: 'retired', needs_reladder: false }).eq('id', row.id);
          const { data: created } = await supabase.from('north_stars').insert({
            user_id: userId,
            status: 'active',
            line,
            confirmed_at: new Date().toISOString(),
          }).select('id').single();
          if (created?.id) activeId = created.id;
        } else {
          await supabase.from('north_stars').update({
            status: 'active',
            line,
            confirmed_at: new Date().toISOString(),
            needs_reladder: false,
          }).eq('id', row.id);
        }
        // Deep Why (constitution v1.2 §5B): their seven layers, in their
        // words, become a reason chain — only if the transcript was stored
        // (memory settings allow it).
        if (canStoreTranscript && Array.isArray(cur?.ladder_transcript)) {
          await saveDeepWhyChain(supabase, userId, activeId, deepWhyLayersFromTranscript(cur.ladder_transcript));
        }
        return { visibleMessage, ladderOpen: false };
      }
      // CONFIRMED without a stored proposal — fall through to deferral
      // (never invent a line)
    }

    if (MARKER_DEFERRED.test(rawOutput) || MARKER_CONFIRMED.test(rawOutput) || forceClose) {
      // Graceful exit. Re-ladder: old line returns to 'active', needs_reladder
      // stays true — eligibility (b)'s cooldown + attempt cap govern the
      // retry, so it resumes "on a later evening", never nightly, and gives
      // up entirely after 3 attempts (eligibility clears the flag).
      // First capture: back to 'seeded' (cooldown applies) or 'declined' at cap.
      // After a set-down, "not now" leaves it set down (the offer was once).
      const update = row.set_down_at
        ? { status: 'set_down' as const, needs_reladder: false, proposed_line: null }
        : state.isReladder
        ? { status: 'active' as const, proposed_line: null }
        : {
            status: row.attempt_count >= 3 ? ('declined' as const) : ('seeded' as const),
            proposed_line: null,
          };
      await supabase.from('north_stars').update(update).eq('id', row.id);
      return { visibleMessage, ladderOpen: false };
    }

    return { visibleMessage, ladderOpen: true };
  } catch {
    return { visibleMessage, ladderOpen: false };
  }
}

/** Active line for surfaces (placecard, orientation). Null-safe, fail-soft. */
export async function getActiveNorthStar(
  supabase: SupabaseClient,
  userId: string,
): Promise<string | null> {
  try {
    const { data } = await supabase
      .from('north_stars')
      .select('line')
      .eq('user_id', userId)
      .eq('status', 'active')
      .not('line', 'is', null)
      .order('confirmed_at', { ascending: false })
      .limit(1)
      .maybeSingle();
    return data?.line ?? null;
  } catch {
    return null;
  }
}

/** Orientation block (spec §5) — identical Phase 23 insertion pattern. */
export function buildNorthStarOrientation(line: string): string {
  return (
    `\n\nThis person is becoming: "${line}" (their own confirmed words). ` +
    `Never quote this at them or mention you know it; let it quietly shape ` +
    `what you notice, the stories you choose, and what you encourage.`
  );
}

/**
 * The user sets their North Star down for now (eval L2). It stops being
 * active, so Peter, mission ideas and honest-challenge moments stop using it;
 * the words stay so they can pick it back up. Returns whether one was set down.
 */
export async function setDownNorthStar(supabase: SupabaseClient, userId: string): Promise<boolean> {
  try {
    const { data, error } = await supabase.from('north_stars')
      .update({
        status: 'set_down',
        set_down_at: new Date().toISOString(),
        needs_reladder: false,
        attempt_count: 0,
        last_attempt_at: null,
        proposed_line: null,
      })
      .eq('user_id', userId)
      .eq('status', 'active')
      .select('id');
    return !error && (data?.length ?? 0) > 0;
  } catch {
    return false;
  }
}

// Peter may set it down in chat only after a clear choice (Chris, 2026-12-01).
export const SET_DOWN_MARKER = /\s*\[\[NORTH_STAR_SET_DOWN\]\]\s*/g;
/** Peter's last message offered to set a goal down ("set it down for now, or…"). */
export function offeredSetDown(peterMessage: string): boolean {
  return /\bset (it|that|this)( goal)? (down|aside)\b/i.test(peterMessage);
}

/** Lets this reply set their North Star down, only if they clearly choose it. */
export function buildSetDownBlock(line: string): string {
  return `\n\nTHEIR GOAL: "${line}" (their words for who they want to become). `
    + 'If, in their own words, they clearly choose to set this down for now (like "set it down", "let\'s drop it for now", "yes, put it aside"), '
    + 'confirm it warmly in one short line, like "Okay. We\'ll set it down for now. You can pick it back up anytime from Your arc in your journal.", '
    + 'and end your message with [[NORTH_STAR_SET_DOWN]]. '
    + 'Only when they have clearly chosen it: if they only said it is hard, not realistic or not a priority right now, do not add it, and offer the choice instead. '
    + 'The [[...]] line is for the system and is never shown.';
}

/** They pick a set-down North Star back up. Returns whether one was restored. */
export async function pickUpNorthStar(supabase: SupabaseClient, userId: string): Promise<boolean> {
  try {
    const { data, error } = await supabase.from('north_stars')
      .update({ status: 'active', set_down_at: null, attempt_count: 0, last_attempt_at: null })
      .eq('user_id', userId)
      .eq('status', 'set_down')
      .select('id');
    return !error && (data?.length ?? 0) > 0;
  } catch {
    return false;
  }
}

/** Their set-down words, if they set one down. Null-safe, fail-soft. */
export async function getSetDownNorthStar(supabase: SupabaseClient, userId: string): Promise<string | null> {
  try {
    const { data } = await supabase.from('north_stars')
      .select('line')
      .eq('user_id', userId)
      .eq('status', 'set_down')
      .not('line', 'is', null)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();
    return data?.line ?? null;
  } catch {
    return null;
  }
}
