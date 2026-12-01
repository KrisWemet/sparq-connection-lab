import { SceneAccent } from '@/components/emotion/EmotionalEnvironment';
import { SparqLogo } from '@/components/brand/SparqMark';
import React, { useEffect, useState } from "react";
import { useRouter } from "next/router";
import { readPendingInvite } from "@/lib/partner-invite";
import { useAuth } from "@/lib/auth-context";
import { motion } from "framer-motion";
import { PeterLoading } from "@/components/PeterLoading";

// Dashboard components
import { PeterGreeting } from "@/components/dashboard/PeterGreeting";
import { supabase } from "@/lib/supabase";

import { Bell, Moon } from "lucide-react";

import { fetchJourneyState, type ClientJourney } from "@/lib/journeys/client";
import { BetaFeedbackDialog } from '@/components/beta/BetaFeedbackDialog';
import { trackPrimaryPathClientEvent } from '@/lib/beta/primaryPath';
import { fetchPlayfulConnectionToday } from '@/lib/playfulConnection';
import type { PlayfulPrompt } from '@/data/playful-prompts';
import { DailySparkCard } from '@/components/playful/DailySparkCard';
import { CoupleQuestionCard } from '@/components/shared/CoupleQuestionCard';
import { CsiPulseCard } from '@/components/dashboard/CsiPulseCard';
import { NorthStarCard } from '@/components/dashboard/NorthStarCard';
import { ExperimentsCard } from '@/components/dashboard/ExperimentsCard';
import { ThirtyDayMirrorCard } from '@/components/dashboard/ThirtyDayMirrorCard';
import { WelcomeBackCard } from '@/components/dashboard/WelcomeBackCard';
import { NeutralObserverCard } from '@/components/dashboard/NeutralObserverCard';
import { DailyPrimeCard } from '@/components/dashboard/DailyPrimeCard';
import { HomeDestinationStrip } from "@/components/dashboard/HomeDestinationStrip";
import { EditorialEyebrow } from "@/components/editorial/EditorialSurface";

// ─── Main Dashboard ───────────────────────────────────────────────────────────
export default function Dashboard() {
  const { user, profile, loading } = useAuth();
  const router = useRouter();
  const [currentDay, setCurrentDay] = useState(1);
  const [activeJourney, setActiveJourney] = useState<ClientJourney | null>(null);
  const [dailySpark, setDailySpark] = useState<PlayfulPrompt | null>(null);
  const [dailySparkOffset, setDailySparkOffset] = useState(0);

  // Evening check-in eligibility
  const [showEveningCTA, setShowEveningCTA] = useState(false);

  // Journey completion state
  const [completionState, setCompletionState] = useState<string | null>(null);

  // Load Active Journey Context + check today's session status
  useEffect(() => {
    // The active journey from the user's account (works on any device).
    let alive = true;
    fetchJourneyState().then((state) => {
      if (alive) setActiveJourney(state?.active ?? null);
    });
    return () => { alive = false; };
  }, []);

  useEffect(() => {
    if (!loading && !user) router.push("/login");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user, loading]);

  useEffect(() => {
    if (!router.isReady || !user) return;
    if (router.query.from !== 'onboarding') return;

    void trackPrimaryPathClientEvent('beta_primary_dashboard_arrived', {
      arrival_source: 'onboarding',
    });
  }, [router.isReady, router.query.from, user]);

  useEffect(() => {
    const userId = user?.id;
    if (!userId) return;

    async function loadDashboardData() {
      try {
        // Someone who signed up but left onboarding half-way would otherwise land
        // here forever. Send them back to finish (onboarding resumes where they
        // stopped) — unless they already practise, which predates onboarding.
        const [{ data: me }, { count: practised }] = await Promise.all([
          supabase.from('profiles').select('isonboarded').eq('id', userId).maybeSingle(),
          supabase.from('daily_sessions').select('id', { count: 'exact', head: true }).eq('user_id', userId),
        ]);
        if (me && me.isonboarded === false && !practised) {
          router.replace('/onboarding');
          return;
        }
        // A partner invite opened before sign-up is waiting.
        if (readPendingInvite()) {
          router.replace('/join-partner');
          return;
        }

        // Fetch user insights + today's session in parallel
        const today = new Date().toISOString().slice(0, 10);
        const [insightsResult, sessionResult] = await Promise.all([
          supabase
            .from("user_insights")
            .select("onboarding_day, journey_completion_state, active_journey_id")
            .eq("user_id", userId)
            .maybeSingle(),
          supabase
            .from("daily_sessions")
            .select("id, status, morning_viewed_at, evening_completed_at")
            .eq("user_id", userId)
            .eq("session_local_date", today)
            .maybeSingle(),
        ]);

        if (insightsResult.data?.onboarding_day) {
          setCurrentDay(Math.max(1, insightsResult.data.onboarding_day));
        }
        if (insightsResult.data?.journey_completion_state) {
          setCompletionState(insightsResult.data.journey_completion_state);
        }

        // Show evening CTA if morning is viewed but evening not yet completed
        const session = sessionResult.data;
        if (session) {
          const morningDone = session.status === 'morning_viewed' || session.status === 'evening_active';
          const eveningNotDone = !session.evening_completed_at;
          if (morningDone && eveningNotDone) {
            setShowEveningCTA(true);
          }
        }
      } catch {}
    }

    loadDashboardData();
  // eslint-disable-next-line react-hooks/exhaustive-deps -- reload per user, not per route change
  }, [user?.id]);

  useEffect(() => {
    if (!user?.id) return;

    let isActive = true;

    void fetchPlayfulConnectionToday({ dailySparkOffset })
      .then((payload) => {
        if (!isActive) return;
        setDailySpark(payload.dailySpark);
      })
      .catch(() => {
        if (!isActive) return;
        setDailySpark(null);
      });

    return () => {
      isActive = false;
    };
  }, [user?.id, dailySparkOffset]);

  if (loading || !user) {
    return <PeterLoading isLoading />;
  }

  const firstName =
    (profile as any)?.name?.split(" ")[0] ||
    user.email?.split("@")[0] ||
    "there";
  const userInitials = firstName[0]?.toUpperCase() ?? "?";

  // CTA logic: journey completed → choose next, otherwise → begin practice
  const isPostJourney = !activeJourney && (completionState === 'pending_decision' || completionState === 'resting');
  const needsEveningReflection = showEveningCTA && !isPostJourney;
  const primaryPrompt = isPostJourney
    ? "You finished this journey. Where will you grow next?"
    : needsEveningReflection
      ? "You started today already. Want to finish your evening reflection?"
      : activeJourney
        ? `Today's focus: ${activeJourney.title}`
        : "What is one small thing you can do today to show up better at home?";
  const primaryCtaLabel = isPostJourney
    ? 'Choose Next Journey'
    : needsEveningReflection
      ? 'Resume Evening Reflection'
      : "Start today's practice →";
  const primaryCtaHref = isPostJourney
    ? '/journeys'
    : needsEveningReflection
      ? '/daily-growth?mode=evening-checkin'
      : '/daily-growth';
  const secondaryCtaLabel = needsEveningReflection ? "Restart Morning Practice" : 'Evening Check-in';

  return (
    <div className="emotion-page min-h-dvh bg-brand-linen pb-24">
      <div className="mx-auto max-w-lg space-y-6 px-4 pt-6">

        {/* ── TOP BAR ── */}
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.4 }}
          className="flex items-center justify-between"
        >
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.24em] text-brand-hover">
              Home
            </p>
            <SparqLogo />
          </div>
          <div className="flex items-center gap-3">
            <button
              aria-label="Notifications"
              className="p-2 rounded-full text-brand-text-secondary hover:bg-brand-parchment transition-colors"
            >
              <Bell size={20} />
            </button>
            <button
              type="button"
              aria-label="Open profile"
              onClick={() => router.push("/profile")}
              className="flex h-8 w-8 items-center justify-center rounded-full bg-brand-primary transition-transform hover:scale-[1.02] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
            >
              <span className="text-white text-sm font-bold">{userInitials}</span>
            </button>
          </div>
        </motion.div>

        {/* ── 1. PETER'S GREETING ── */}
        <PeterGreeting firstName={firstName} />

        {/* ── WELCOME BACK — renders only after a 3+ day gap (spec §4) ── */}
        <WelcomeBackCard />

        {/* ── NORTH STAR — who you're becoming (renders only once captured) ── */}
        <NorthStarCard />

        {/* Renders only when a self-chosen experiment is due for a check-in. */}
        <ExperimentsCard compact />

        {/* Day-30 mirror teaser — only once eligible and not yet written. */}
        <ThirtyDayMirrorCard compact />

        {/* ── 2. TODAY'S PRACTICE CTA ── */}
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.4, delay: 0.08 }}
          className="emotion-featured emotion-surface relative overflow-hidden rounded-[34px] border border-brand-primary/12 bg-brand-parchment px-6 py-6 shadow-[0_26px_60px_hsl(var(--shadow)/0.12)]"
        >
          <SceneAccent kind="bridge" className="mb-2 -mt-4 h-28 w-full" />
          <div className="relative">
            <EditorialEyebrow className="mb-3 text-brand-hover">
              {activeJourney
                ? `${activeJourney.title} — Day ${Math.min(activeJourney.journey_day, activeJourney.days)}`
                : `Day ${currentDay}`}
            </EditorialEyebrow>
            <p className="max-w-[16rem] font-serif italic text-[28px] leading-[1.15] text-brand-espresso">
              {primaryPrompt}
            </p>
            <p className="mt-4 max-w-[18rem] text-sm leading-relaxed text-brand-taupe">
              Start with the one next step that matters most today.
            </p>
          </div>

          <div className="relative mt-6 space-y-3">
            <button
              onClick={() => router.push(primaryCtaHref)}
              className="w-full rounded-[22px] bg-brand-primary px-4 py-3 text-sm font-bold text-white transition-colors hover:bg-brand-hover"
            >
              {primaryCtaLabel}
            </button>

            <div className="flex justify-center">
              <BetaFeedbackDialog
                stage={dailySpark ? 'dashboard_playful_layer' : 'dashboard'}
                context={{
                  current_day: currentDay,
                  active_journey_id: activeJourney?.journey_id || null,
                  playful_visible: Boolean(dailySpark),
                  playful_surface: dailySpark ? 'dashboard' : null,
                  playful_prompt_id: dailySpark?.id || null,
                  playful_prompt_bucket: dailySpark?.bucket || null,
                }}
                title={dailySpark ? 'How did this page feel?' : undefined}
                description={
                  dailySpark
                    ? 'Did the light prompt feel warm, helpful, easy to ignore, or a little off?'
                    : undefined
                }
                placeholder={
                  dailySpark
                    ? 'Tell us if the spark felt helpful, cheesy, distracting, or easy to use.'
                    : undefined
                }
                triggerClassName="inline-flex items-center gap-2 text-sm font-medium text-brand-taupe transition-colors hover:text-brand-espresso"
              />
            </div>

            {/* Evening check-in CTA — shown when morning is done */}
            {showEveningCTA && !isPostJourney && (
              <button
                onClick={() => router.push(needsEveningReflection ? '/daily-growth' : '/daily-growth?mode=evening-checkin')}
                className="flex w-full items-center justify-center gap-2 rounded-[22px] border border-brand-primary/12 bg-popover/65 py-3 text-sm font-medium text-brand-espresso transition-colors hover:bg-popover"
              >
                <Moon size={16} />
                {secondaryCtaLabel}
              </button>
            )}
          </div>
        </motion.div>

        {/* Day 1 keeps one clear thing to do: the practice. The shared
            question, the spark and the daily prime join once the first day is
            done. The shared question renders nothing for unlinked people. */}
        {currentDay > 1 && <CoupleQuestionCard />}

        {dailySpark && currentDay > 1 && (
          <DailySparkCard
            prompt={dailySpark}
            surface="dashboard"
            onSwap={() => setDailySparkOffset((current) => current + 1)}
          />
        )}

        <CsiPulseCard />

        <NeutralObserverCard />

        {/* Daily micro-prime (PRD §4.3) — connective tissue between reflections */}
        {currentDay > 1 && <DailyPrimeCard />}

        <HomeDestinationStrip />

        {/* Persistent, low-key crisis link (Master PRD §4.2/§7 — manual link only) */}
        <div className="pb-2 text-center">
          <button
            onClick={() => router.push('/help-now')}
            className="text-xs text-brand-taupe underline underline-offset-2 transition-colors hover:text-brand-taupe"
          >
            Need help now?
          </button>
        </div>
      </div>
    </div>
  );
}
