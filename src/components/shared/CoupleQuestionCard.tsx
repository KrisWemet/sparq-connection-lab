import React, { useCallback, useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { PeterAvatar } from '@/components/dashboard/PeterAvatar';
import { buildAuthedHeaders } from '@/lib/api-auth';
import { useAuth } from '@/lib/auth-context';
import { TONE } from '@/lib/moment-tone';
import { cn } from '@/lib/utils';

type Opened = { mine: string; theirs: string };
type QuestionState = {
  linked: boolean;
  available?: boolean;
  date?: string;
  question?: { id: string; prompt: string };
  mine?: { body: string; open_together: boolean } | null;
  partner_waiting?: boolean;
  opened?: Opened | null;
  history?: Array<Opened & { date: string; prompt: string }>;
};

function localDate(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

function shortDate(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

const link = 'press inline-flex min-h-[44px] items-center text-sm font-semibold text-brand-text-secondary underline underline-offset-4';
const quiet = 'press min-h-[44px] rounded-2xl border border-brand-border bg-popover/60 px-4 text-sm font-semibold text-brand-espresso hover:bg-popover';
const answerText = 'font-serif italic text-[15px] leading-relaxed text-brand-espresso whitespace-pre-wrap';

/**
 * "Same question, two answers" for linked couples. Each partner answers
 * privately; Keep it private is the default. Answers open only when both
 * tap Open together, and then for both at the same time (constitution §8).
 * Renders `whenUnlinked` for anyone without a mutual link.
 */
export function CoupleQuestionCard({
  whenUnlinked = null,
  showHistory = false,
}: {
  whenUnlinked?: React.ReactNode;
  showHistory?: boolean;
}) {
  const { profile } = useAuth();
  const name = profile?.partner_name?.trim() || 'your partner';
  const Name = name.charAt(0).toUpperCase() + name.slice(1);

  const [state, setState] = useState<QuestionState | null>(null);
  const [failed, setFailed] = useState(false);
  const [mode, setMode] = useState<'idle' | 'editing' | 'confirm'>('idle');
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try {
      const headers = await buildAuthedHeaders();
      const res = await fetch(`/api/couple/question?date=${localDate()}${showHistory ? '&history=1' : ''}`, { headers });
      if (!res.ok) throw new Error('load failed');
      setState(await res.json());
    } catch {
      setFailed(true);
    }
  }, [showHistory]);

  useEffect(() => { void load(); }, [load]);

  async function save(payload: { body?: string; open_together?: boolean }) {
    setBusy(true);
    setError('');
    try {
      const headers = await buildAuthedHeaders({ 'Content-Type': 'application/json' });
      const res = await fetch(`/api/couple/question${showHistory ? '?history=1' : ''}`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ date: state?.date ?? localDate(), ...payload }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || '');
      setState(data);
      setMode('idle');
    } catch (err) {
      setError(err instanceof Error && err.message ? err.message : 'That didn’t save. Try again in a moment.');
    } finally {
      setBusy(false);
    }
  }

  if (failed || (state && (!state.linked || state.available === false))) return <>{whenUnlinked}</>;
  if (!state?.question) return null;

  const mine = state.mine ?? null;
  const writing = !state.opened && (!mine || mode === 'editing');

  return (
    <motion.section
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
      className={cn(TONE.connect.card, 'rounded-3xl p-5 space-y-4')}
    >
      <div>
        <p className={cn('text-xs font-semibold tracking-widest uppercase', TONE.connect.eyebrow)}>
          Same question, two answers
        </p>
        <p className="mt-2 font-serif italic text-[19px] leading-snug text-brand-espresso">
          {state.question.prompt}
        </p>
      </div>

      {state.opened ? (
        /* ── Both opened: the reveal ── */
        <div className="space-y-4">
          <div className="flex items-center gap-3">
            <PeterAvatar mood="afternoon" size={32} />
            <p className="font-serif italic text-brand-espresso">Same question. Two ways of seeing it.</p>
          </div>
          <div className="space-y-3">
            <div className={cn(TONE.connect.inset, 'rounded-2xl p-4')}>
              <p className="mb-1 text-xs font-semibold tracking-widest uppercase text-brand-text-secondary">You</p>
              <p className={answerText}>{state.opened.mine}</p>
            </div>
            <div className={cn(TONE.connect.inset, 'rounded-2xl p-4')}>
              <p className="mb-1 text-xs font-semibold tracking-widest uppercase text-brand-text-secondary">{Name}</p>
              <p className={answerText}>{state.opened.theirs}</p>
            </div>
          </div>
          <p className="text-sm leading-relaxed text-brand-text-secondary">
            Anything here you&apos;d like to ask them about tonight?
          </p>
          <div>
            <button type="button" disabled={busy} onClick={() => save({ open_together: false })} className={link}>
              Hide my answer
            </button>
            <p className="text-xs leading-relaxed text-brand-text-secondary">
              {Name} has already seen it, but it won&apos;t stay here.
            </p>
          </div>
        </div>
      ) : mode === 'confirm' ? (
        /* ── Check the exact words before opening ── */
        <div className="space-y-3">
          <p className="text-sm text-brand-espresso">This is what {name} will see. You can still change it.</p>
          <div className={cn(TONE.connect.inset, 'rounded-2xl p-4')}>
            <p className={answerText}>{draft}</p>
          </div>
          <p className="text-xs leading-relaxed text-brand-text-secondary">
            Your answer opens only if {name} opens theirs too. Then you both see both, at the same time.
          </p>
          <div className="grid grid-cols-2 gap-2">
            <button type="button" disabled={busy} onClick={() => setMode(mine ? 'idle' : 'editing')} className={quiet}>
              Not yet
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => save({ ...(draft !== mine?.body ? { body: draft } : {}), open_together: true })}
              className={cn(TONE.connect.button, 'min-h-[44px] rounded-2xl px-4 text-sm disabled:opacity-50')}
            >
              {busy ? 'Opening…' : 'Open together'}
            </button>
          </div>
        </div>
      ) : writing ? (
        /* ── Write (or change) your answer ── */
        <div className="space-y-3">
          <p className="text-sm leading-relaxed text-brand-text-secondary">
            You&apos;ll both get this question today. Your answer stays yours.
          </p>
          {!mine && state.partner_waiting && (
            <p className={cn(TONE.connect.inset, 'rounded-2xl p-3 text-sm leading-relaxed text-brand-espresso')}>
              {Name} answered today&apos;s question and would like to open answers together. No rush. Answer when you like, or not at all.
            </p>
          )}
          <textarea
            value={draft}
            onChange={e => setDraft(e.target.value)}
            rows={3}
            maxLength={1000}
            aria-label="Your answer"
            placeholder="One line is enough."
            className="w-full rounded-xl border border-input bg-popover p-3 text-sm text-brand-espresso placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring"
          />
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              disabled={!draft.trim() || busy}
              onClick={() => save({ body: draft.trim(), ...(mine ? {} : { open_together: false }) })}
              className={cn(quiet, 'disabled:opacity-50')}
            >
              Keep it private
            </button>
            <button
              type="button"
              disabled={!draft.trim() || busy}
              onClick={() => { setDraft(draft.trim()); setMode('confirm'); }}
              className={cn(TONE.connect.button, 'min-h-[44px] rounded-2xl px-4 text-sm disabled:opacity-50')}
            >
              Open together
            </button>
          </div>
        </div>
      ) : mine?.open_together ? (
        /* ── Sealed: waiting for the partner's own choice ── */
        <div className="space-y-2">
          <div className={cn(TONE.connect.inset, 'rounded-2xl p-4')}>
            <p className={answerText}>{mine.body}</p>
          </div>
          <p className="text-sm leading-relaxed text-brand-espresso">
            Sealed. If {name} opens theirs too, you&apos;ll both see both.
          </p>
          <button type="button" disabled={busy} onClick={() => save({ open_together: false })} className={link}>
            Take it back
          </button>
        </div>
      ) : mine ? (
        /* ── Answered, kept private ── */
        <div className="space-y-3">
          <div className={cn(TONE.connect.inset, 'rounded-2xl p-4')}>
            <p className="mb-1 text-xs font-semibold tracking-widest uppercase text-brand-text-secondary">Yours, kept private</p>
            <p className={answerText}>{mine.body}</p>
          </div>
          {state.partner_waiting && (
            <p className="text-sm leading-relaxed text-brand-espresso">
              {Name} would like to open answers together. No rush, and keeping yours private is fine too.
            </p>
          )}
          <div className="grid grid-cols-2 gap-2">
            <button type="button" disabled={busy} onClick={() => { setDraft(mine.body); setMode('editing'); }} className={quiet}>
              Change it
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => { setDraft(mine.body); setMode('confirm'); }}
              className={cn(TONE.connect.button, 'min-h-[44px] rounded-2xl px-4 text-sm disabled:opacity-50')}
            >
              Open together
            </button>
          </div>
        </div>
      ) : null}

      {error && <p className="text-xs text-brand-hover">{error}</p>}

      {showHistory && state.history && state.history.length > 0 && (
        <div className="space-y-3 border-t border-brand-coral/20 pt-4">
          <p className={cn('text-xs font-semibold tracking-widest uppercase', TONE.connect.eyebrow)}>
            Questions you opened together
          </p>
          {state.history.map(h => (
            <div key={h.date} className="space-y-1">
              <p className="text-xs text-brand-text-secondary">{shortDate(h.date)} &middot; {h.prompt}</p>
              <p className="text-sm text-brand-espresso"><span className="font-semibold">You:</span> {h.mine}</p>
              <p className="text-sm text-brand-espresso"><span className="font-semibold">{Name}:</span> {h.theirs}</p>
            </div>
          ))}
        </div>
      )}
    </motion.section>
  );
}
