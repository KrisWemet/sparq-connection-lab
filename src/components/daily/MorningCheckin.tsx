import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { AnimatePresence, motion } from 'framer-motion';
import { PeterAvatar } from '@/components/dashboard/PeterAvatar';
import { buildAuthedHeaders } from '@/lib/api-auth';
import { ARRIVAL_CHOICES, CHECKIN_COPY as C, type Arrival } from '@/lib/morning-checkin-copy';
import { TONE } from '@/lib/moment-tone';
import { cn } from '@/lib/utils';

type FollowUp = { kind: 'mission' | 'yesterday'; id: string; text: string };
type Step = 'loading' | 'hidden' | 'arrival' | 'comfort' | 'breathing' | 'afterBreath' | 'rested' | 'follow' | 'note' | 'offerShort' | 'done';

function localDate(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

async function post(path: string, body: unknown, method = 'POST') {
  try {
    const headers = await buildAuthedHeaders({ 'Content-Type': 'application/json' });
    await fetch(path, { method, headers, body: JSON.stringify(body) });
  } catch {
    // Best effort: the check-in never blocks the practice.
  }
}

const choice = 'press w-full min-h-[48px] rounded-2xl border-2 border-brand-primary/20 bg-brand-parchment px-4 text-left font-medium text-brand-espresso hover:border-brand-primary hover:bg-brand-primary/5 active:scale-[0.98]';
const link = 'press inline-flex min-h-[44px] items-center text-sm font-semibold text-brand-text-secondary underline underline-offset-4';
const quietButton = 'press min-h-[44px] rounded-2xl border border-brand-border bg-popover/60 px-4 text-sm font-semibold text-brand-espresso hover:bg-popover';

/**
 * Peter's morning check-in (constitution §6, §6B): emotional state first,
 * at most one "what happened?", then today. Every step can be skipped, and
 * a heavy day ends with comfort, not a task. Lines are authored
 * (src/lib/morning-checkin-copy.ts), so no new AI prompt is involved.
 */
export function MorningCheckin({
  sessionId,
  onShortVersion,
  onFullPractice,
}: {
  sessionId: string | null;
  onShortVersion: () => void;
  onFullPractice: () => void;
}) {
  const [step, setStep] = useState<Step>('loading');
  const [arrival, setArrival] = useState<Arrival | null>(null);
  const [followUp, setFollowUp] = useState<FollowUp | null>(null);
  const [tried, setTried] = useState<boolean | null>(null);
  const [note, setNote] = useState('');
  const [thanked, setThanked] = useState(false);
  const [breathIn, setBreathIn] = useState(true);
  const date = localDate();

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const headers = await buildAuthedHeaders();
        const res = await fetch(`/api/daily/checkin?date=${date}${sessionId ? `&session_id=${sessionId}` : ''}`, { headers });
        const data = res.ok ? await res.json() : null;
        if (!active) return;
        if (!data?.available) return setStep('hidden');
        setFollowUp(data.follow_up ?? null);
        if (data.rested) return setStep('rested');
        if (data.arrival) {
          setArrival(data.arrival);
          return setStep(data.follow_up ? 'follow' : 'hidden');
        }
        setStep('arrival');
      } catch {
        if (active) setStep('hidden');
      }
    })();
    return () => { active = false; };
  }, [date, sessionId]);

  // One slow breath: four seconds in, four seconds out.
  useEffect(() => {
    if (step !== 'breathing') return;
    setBreathIn(true);
    const out = setTimeout(() => setBreathIn(false), 4000);
    const done = setTimeout(() => setStep('afterBreath'), 8000);
    return () => { clearTimeout(out); clearTimeout(done); };
  }, [step]);

  function afterFollowUp(answered: Arrival | null) {
    setStep(answered === 'stretched' ? 'offerShort' : 'done');
  }

  function chooseArrival(value: Arrival | null) {
    setArrival(value);
    if (value && sessionId) void post('/api/daily/checkin', { date, session_id: sessionId, arrival: value });
    if (value === 'heavy') return setStep('comfort');
    if (followUp) return setStep('follow');
    afterFollowUp(value);
  }

  function answerFollowUp(didTry: boolean) {
    setTried(didTry);
    // "Not yet, keep it" on a mission re-plans it, with nothing more to ask.
    if (followUp?.kind === 'mission' && !didTry) {
      void post('/api/experiments', { id: followUp.id, status: 'planned', snooze_days: 2 }, 'PATCH');
      setThanked(true);
      return afterFollowUp(arrival);
    }
    setStep('note');
  }

  function saveNote(withNote: boolean) {
    if (!followUp || tried === null) return;
    const text = withNote ? note.trim() : '';
    if (followUp.kind === 'mission') {
      void post('/api/experiments', { id: followUp.id, status: 'tried', ...(text ? { outcome_note: text } : {}) }, 'PATCH');
    } else {
      void post('/api/daily/checkin', { date, follow_up: { kind: 'yesterday', id: followUp.id, tried, ...(text ? { note: text } : {}) } });
    }
    setThanked(true);
    afterFollowUp(arrival);
  }

  function rest() {
    if (sessionId) void post('/api/daily/checkin', { date, session_id: sessionId, rest: true });
    setStep('rested');
  }

  if (step === 'loading' || step === 'hidden') return null;
  if (step === 'done') {
    return thanked ? (
      <p className="px-1 font-serif italic text-[15px] leading-relaxed text-brand-text-secondary">{C.thanks}</p>
    ) : null;
  }

  const heavyPath = step === 'comfort' || step === 'breathing' || step === 'afterBreath' || step === 'rested';
  const peterState = heavyPath ? 'grounding' : step === 'follow' || step === 'note' ? 'listening' : 'welcoming';

  return (
    <motion.section
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
      className={cn(heavyPath ? TONE.repair.card : TONE.understand.card, 'rounded-3xl p-5 space-y-4')}
      aria-live="polite"
    >
      <div className="flex items-center gap-3">
        <PeterAvatar state={peterState} size={44} />
        <p className="text-xs font-semibold tracking-widest uppercase text-brand-hover">{C.eyebrow}</p>
      </div>

      <AnimatePresence mode="wait">
        <motion.div
          key={step}
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.25 }}
          className="space-y-3"
        >
          {step === 'arrival' && (
            <>
              <p className="font-serif italic text-[19px] leading-snug text-brand-espresso">{C.question}</p>
              <div className="flex flex-col gap-2">
                {ARRIVAL_CHOICES.map(c => (
                  <button key={c.value} type="button" onClick={() => chooseArrival(c.value)} className={choice}>
                    {c.label}
                  </button>
                ))}
              </div>
              <div className="text-center">
                <button type="button" onClick={() => chooseArrival(null)} className={link}>{C.skip}</button>
              </div>
            </>
          )}

          {step === 'comfort' && (
            <>
              <p className="font-serif italic text-[17px] leading-relaxed text-brand-espresso">{C.heavyLine}</p>
              <p className="text-sm leading-relaxed text-brand-text-secondary">{C.heavyAsk}</p>
              <div className="grid grid-cols-2 gap-2">
                <button type="button" onClick={() => setStep('breathing')} className={quietButton}>{C.breathe}</button>
                <button type="button" onClick={rest} className={quietButton}>{C.rest}</button>
              </div>
            </>
          )}

          {step === 'breathing' && (
            <div className="flex flex-col items-center gap-4 py-2">
              <motion.div
                aria-hidden="true"
                className="h-20 w-20 rounded-full bg-calm/40 border border-calm"
                animate={{ scale: breathIn ? 1.5 : 1 }}
                transition={{ duration: 4, ease: 'easeInOut' }}
              />
              <p className="font-serif italic text-[17px] text-brand-espresso">{breathIn ? C.breatheIn : C.breatheOut}</p>
            </div>
          )}

          {step === 'afterBreath' && (
            <>
              <p className="font-serif italic text-[17px] leading-relaxed text-brand-espresso">{C.afterBreath}</p>
              <div className="grid grid-cols-2 gap-2">
                <button type="button" onClick={rest} className={quietButton}>{C.rest}</button>
                <button type="button" onClick={onFullPractice} className={quietButton}>{C.fullPractice}</button>
              </div>
            </>
          )}

          {step === 'rested' && (
            <>
              <p className="font-serif italic text-[17px] leading-relaxed text-brand-espresso">{C.rested}</p>
              <div className="text-center">
                <button type="button" onClick={onFullPractice} className={link}>{C.practiceAnyway}</button>
              </div>
            </>
          )}

          {step === 'follow' && followUp && (
            <>
              <p className="font-serif italic text-[17px] leading-relaxed text-brand-espresso">
                {followUp.kind === 'mission' ? C.missionAsk(followUp.text) : C.yesterdayAsk(followUp.text)}
              </p>
              <div className="grid grid-cols-2 gap-2">
                <button type="button" onClick={() => answerFollowUp(true)} className={quietButton}>{C.tried}</button>
                <button type="button" onClick={() => answerFollowUp(false)} className={quietButton}>
                  {followUp.kind === 'mission' ? C.notYetMission : C.notThisTime}
                </button>
              </div>
            </>
          )}

          {step === 'note' && (
            <>
              <p className="text-sm leading-relaxed text-brand-espresso">{tried ? C.triedPrompt : C.notPrompt}</p>
              <textarea
                value={note}
                onChange={e => setNote(e.target.value)}
                rows={2}
                maxLength={500}
                aria-label={tried ? C.triedPrompt : C.notPrompt}
                className="w-full rounded-xl border border-input bg-popover p-3 text-sm text-brand-espresso placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring"
              />
              <div className="grid grid-cols-2 gap-2">
                <button type="button" onClick={() => saveNote(false)} className={quietButton}>{C.skipNote}</button>
                <button type="button" disabled={!note.trim()} onClick={() => saveNote(true)}
                  className={cn(TONE.understand.button, 'min-h-[44px] rounded-2xl px-4 text-sm disabled:opacity-50')}>
                  {C.save}
                </button>
              </div>
            </>
          )}

          {step === 'offerShort' && (
            <>
              {thanked && <p className="text-sm text-brand-text-secondary">{C.thanks}</p>}
              <p className="font-serif italic text-[17px] leading-relaxed text-brand-espresso">{C.stretchedLine}</p>
              <div className="grid grid-cols-2 gap-2">
                <button type="button" onClick={onShortVersion} className={cn(TONE.understand.button, 'min-h-[44px] rounded-2xl px-4 text-sm')}>
                  {C.shortVersion}
                </button>
                <button type="button" onClick={onFullPractice} className={quietButton}>{C.fullPractice}</button>
              </div>
            </>
          )}
        </motion.div>
      </AnimatePresence>

      {heavyPath && (
        <p className="text-xs leading-relaxed text-brand-text-secondary">
          <Link href="/help-now" className="font-semibold underline underline-offset-2">{C.helpNow}</Link>
        </p>
      )}
    </motion.section>
  );
}
