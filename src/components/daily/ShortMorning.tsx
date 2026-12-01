import React, { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { ChevronLeft } from 'lucide-react';
import { PeterAvatar } from '@/components/dashboard/PeterAvatar';

interface ShortMorningProps {
  day: number;
  morningAction: string;
  morningStory: string;
  onCommit: () => void;
  onChooseFull: () => void;
  onBack: () => void;
}

/**
 * The short version of the morning: today's step first, the story one tap
 * away. For busy or heavy days — the user's choice, never a verdict.
 * Committing counts the day exactly like the full morning.
 */
export function ShortMorning({ day, morningAction, morningStory, onCommit, onChooseFull, onBack }: ShortMorningProps) {
  const [storyOpen, setStoryOpen] = useState(false);

  return (
    <div className="emotion-page min-h-dvh bg-brand-linen flex flex-col font-sans">
      <div className="flex items-center gap-2 px-5 pt-5 pb-3">
        <button
          onClick={onBack}
          aria-label="Back"
          className="p-1.5 rounded-xl text-brand-hover hover:bg-brand-primary/10 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <ChevronLeft size={20} />
        </button>
        <span className="text-xs font-semibold tracking-widest uppercase text-brand-hover">
          Day {day} &middot; Morning
        </span>
      </div>

      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
        className="flex-1 overflow-y-auto pb-24"
      >
        <div className="max-w-lg mx-auto px-4 py-6 space-y-5">
          <div className="flex justify-center">
            <PeterAvatar mood="morning" size={56} />
          </div>

          <div className="bg-brand-parchment rounded-3xl p-5 border border-brand-primary/10 shadow-sm">
            <p className="text-xs font-semibold tracking-widest uppercase text-brand-hover mb-3">
              Today&apos;s step
            </p>
            <p className="font-serif italic text-brand-espresso text-[17px] leading-relaxed">
              {morningAction}
            </p>
          </div>

          {morningStory && (
            <div>
              <button
                type="button"
                onClick={() => setStoryOpen(open => !open)}
                aria-expanded={storyOpen}
                className="press inline-flex min-h-[44px] items-center text-sm font-semibold text-brand-text-secondary underline underline-offset-4"
              >
                {storyOpen ? 'Hide the story' : 'Read today’s story'}
              </button>
              <AnimatePresence initial={false}>
                {storyOpen && (
                  <motion.div
                    key="story"
                    initial={{ opacity: 0, height: 0 }}
                    animate={{ opacity: 1, height: 'auto' }}
                    exit={{ opacity: 0, height: 0 }}
                    transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
                    className="overflow-hidden"
                  >
                    <p
                      className="mt-2 font-serif italic leading-relaxed text-brand-espresso text-[15px]"
                      style={{ whiteSpace: 'pre-wrap' }}
                    >
                      {morningStory}
                    </p>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          )}

          <button
            onClick={onCommit}
            className="press w-full bg-brand-primary text-white font-bold py-4 rounded-2xl hover:bg-brand-hover transition-colors text-base"
          >
            I&apos;ll try it today
          </button>

          <div className="text-center">
            <button
              type="button"
              onClick={onChooseFull}
              className="press inline-flex min-h-[44px] items-center text-sm font-semibold text-brand-text-secondary underline underline-offset-4"
            >
              Want the full practice instead?
            </button>
          </div>
        </div>
      </motion.div>
    </div>
  );
}
