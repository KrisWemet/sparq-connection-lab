---
name: sparq-architecture
description: "Core architecture and spec reference for the Sparq Connection relationship app. Use this skill whenever working on ANY Sparq Connection feature, component, database query, API endpoint, or bug fix. Always consult this before writing Sparq code."
---

# Sparq Connection — Architecture Skill

## What Is Sparq?

Sparq Connection is an AI-powered relationship enhancement app grounded in **EFT (Emotionally Focused Therapy)**, **ACT (Acceptance and Commitment Therapy)**, **Gottman Method**, and **Narrative Therapy** frameworks. It is a "relationship gym" — not therapy. It uses structured daily practice, AI coaching, and partner synchronization to build lasting behavioral change in couples.

**Key constraint**: No crisis intervention features, no diagnostic language, no clinical claims. Peter (the AI coach) is a guide, not a therapist.

---

## Mascot: Peter the Otter

Peter the otter appears throughout the UX as a warm, wise companion. He delivers morning stories, facilitates evening reflections, and adapts his personality based on inferred user traits (attachment style, conflict style, love language). He speaks like a caring friend — never preachy, never clinical.

- Avatar component: `src/components/dashboard/PeterAvatar.tsx` (SVG, mood-driven)
- Loading screen: `src/components/PeterLoading.tsx` (always use this for loading states)
- Chat API: `POST /api/peter/chat`
- Morning story: generated in `POST /api/daily/session/start`; `POST /api/peter/morning` is the fallback
- Model: OpenRouter → Claude Haiku 4.5 (primary), with fallback chain

---

## Tech Stack

| Layer | Technology |
|---|---|
| Framework | Next.js 13 (Pages Router) |
| Language | TypeScript 5 |
| Styling | Tailwind CSS 3 + shadcn/ui (Radix primitives) |
| Backend/DB | Supabase (PostgreSQL, Auth, Realtime, Edge Functions, pgvector) |
| AI (chat) | OpenRouter → Claude Haiku 4.5 |
| AI (analysis) | OpenAI GPT-4o-mini (trait inference, moderation, embeddings) |
| Memory | Supabase pgvector (`src/lib/server/memory.ts`) — no Mem0 SDK |
| Animation | Framer Motion |
| State | React Context (Auth, Subscription) + TanStack React Query |
| Deployment | Vercel |

---

## Core Architecture: The Daily Loop

The Daily Loop is the core engagement engine — a daily cycle on `/daily-growth` (`src/pages/daily-growth.tsx`): morning story and step, real life, evening reflection. With an active journey it follows that journey's days; without one it runs the 14 base days, then graduates. Full user-facing flow: `CLAUDE.md` → The Daily Loop.

**No emotional check-in before content yet.** Constitution §6B calls for one; the page opens straight into the morning story. Comfort-first happens only in the evening reflection chat (`conversation-mode.ts` → Stabilize). Building the check-in needs Chris's OK.

### Phase 1: Morning (story + today's step)
- `POST /api/daily/session/start` → creates/resumes today's `daily_sessions` row and fills `morning_story` / `morning_action`: from the active journey's day content, otherwise written by Peter (`getMorningStoryPrompt`, the day's concept)
- `POST /api/peter/morning` is only the fallback when `session/start` fails
- "I'll do this today" → `POST /api/daily/session/morning-viewed` → status `morning_viewed`. The day counts toward practice days here (`20261003160000_practice_days_count_real_steps.sql`)

### Phase 2: Real life
- The user tries the step during the day. Back on `/daily-growth`, they hold a button to mark it done before the evening chat (page state plus an analytics event; not stored on the session)

### Phase 3: Evening (two ways in)
- **Reflection chat** (`/daily-growth`): `POST /api/peter/chat` with `eveningContext` (day, today's step, journey reflection prompt). "Finish" appears after 2 turns, the chat closes after 3 (North Star ladder nights run longer). "Finish Day N" → `POST /api/daily/session/complete` → status `completed`
- **Light check-in** (`/daily-growth?mode=evening-checkin`, the dashboard's main button after the morning): `EveningCheckin` → `POST /api/daily/session/evening-checkin` (tried it? + one reflection + Peter's reply). Saves the reflection and `evening_completed_at`; it does not set status `completed`
- **After `session/complete`** (fire-and-forget):
  - Trait inference: `analyzeProfileTraits` (`src/lib/server/profile-analysis.ts`), which also keeps zero or more *distilled* memories (kind + importance) → pgvector; "nothing worth remembering" is valid (`docs/PERSON_MODEL.md` §5)
  - Peter's next greeting: `generateGreeting` (shown on the next home card)
  - Nothing is generated for the partner: private reflections never cross into shared space without explicit action (constitution §8)

### Session State Machine
```
status: morning_ready → morning_viewed → completed
phase:  morning       → evening        → complete
```
Stored in `daily_sessions` (`evening_active` is in the type and checked by the pages, but no route sets it). Unique constraint: one session per user per local day (`user_id, session_local_date`).

### 14-Day Concept Progression
Days 1-14 cover: Presence → Gratitude → Curiosity → Regulation → Positive Attention → Intimacy → Attunement → Joy → Clean Repair → Presence → Self-Awareness → Levity → Appreciation → Shared Future

---

## Core Architecture: Skill Tree

Unlocks after Day 14 graduation. Provides ongoing structured growth.

### 5 Tracks
1. **Communication** — expressing needs, active listening, bid recognition
2. **Conflict Repair** — de-escalation, soft startup, repair attempts
3. **Emotional Intimacy** — vulnerability, empathic responding, emotional check-ins
4. **Trust & Security** — consistency rituals, boundary respect, secure base
5. **Shared Vision** — values alignment, dream sharing, life vision mapping

### Progression
- Levels: Locked → Beginner → Intermediate → Advanced
- XP earned from daily activities → `skill_progress` table
- Gate: `profiles.discovery_day >= 15`
- Page: `/skill-tree`
- Graduation report recommends a starting track based on user's inferred traits

---

## Supabase Patterns

### Auth
- Supabase Auth with email/password
- Auth context: `src/lib/auth-context.tsx` — provides `user`, `profile`, `session`, `login`, `logout`
- API auth middleware: `src/lib/server/supabase-auth.ts` → `getAuthedContext()` returns `{ supabase, userId }`

### RLS Policies
- All tables have RLS enabled
- Core pattern: users read/write only their own rows
- Partners can read each other's profile row (via `partner_id`) — never each other's traits, memories, reflections or other Person Model data
- Shared space: `couple_spaces` / `shared_items` / `interaction_cycles` — only what a partner explicitly shared (`docs/RELATIONSHIP_MODEL.md`)
- Admin bypass via `is_admin()` database function

### Realtime
- Not used today. If added, only for explicitly shared data — never a partner's private activity, completion or presence (see `sparq-db`)

### Edge Functions
- `send-partner-invite` — sends invitation emails with invite codes
- `memory-operations` — legacy, on the deprecated `conversation_memories` table; don't build on it

### Supabase Client
- **Canonical**: `src/lib/supabase.ts` (uses `process.env.NEXT_PUBLIC_*`)
- (The legacy `src/integrations/supabase/client.ts` shim was removed in 2026-09.)

---

## Database Schema (Key Tables)

> Full schema with column definitions: see `references/architecture-overview.md`

### User Domain
- `profiles` — user profile, partner link, discovery_day, streak, points
- `profile_traits` — inferred psychological traits (attachment, conflict style, love language)
- `user_preferences` — notification, privacy, AI memory settings
- `user_entitlements` — subscription tier and period
- `user_roles` — RBAC (user, admin, partner)

### Daily Loop
- `daily_sessions` — one row per user per day, tracks phase progression
- `daily_questions` / `daily_question_responses` — question bank and answers

### Journeys & Skills
- `journeys` / `journey_questions` / `user_journeys` / `journey_responses`
- `skill_progress` — track, skill, level, XP per user

### Partner System
- `partner_invitations` — invite codes with 7-day expiry
- `couple_spaces` / `shared_items` / `interaction_cycles` — the "Us" space (explicit sharing only)

### AI & Memory
- `memories` — distilled memories with kind + importance (pgvector)
- `self_discoveries`, `experiments`, `user_reasons`, `rejected_hypotheses` — the user's own conclusions, experiments/missions, reasons and Peter's corrected guesses (private)
- `weekly_insights` — patterns, growth edge, strength (cached weekly)
- `graduation_reports` — Day 14 personalized reports

### Safety & Analytics
- `conflict_episodes` — conflict tracking with resolution timestamps
- `analytics_events` / `user_activities` — event logging

---

## Key File Paths

| Purpose | Path |
|---|---|
| Auth context | `src/lib/auth-context.tsx` |
| Supabase client | `src/lib/supabase.ts` |
| API auth middleware | `src/lib/server/supabase-auth.ts` |
| Trait analysis | `src/lib/server/profile-analysis.ts` |
| Entitlements | `src/lib/server/entitlements.ts` + `src/lib/product.ts` |
| Memory (pgvector) | `src/lib/server/memory.ts` |
| Safety system | `src/lib/safety.ts` |
| Morning parser | `src/lib/morning-parser.ts` |
| Daily session APIs | `src/pages/api/daily/session/` |
| Peter AI APIs | `src/pages/api/peter/` |
| Dashboard | `src/pages/dashboard.tsx` |
| Daily growth | `src/pages/daily-growth.tsx` |
| Skill tree | `src/pages/skill-tree.tsx` |
| Peter avatar | `src/components/dashboard/PeterAvatar.tsx` |
| Peter loading | `src/components/PeterLoading.tsx` |

---

## Key Constraints

1. **Not therapy**: No diagnostic language, no clinical claims, no crisis intervention. Peter is a "relationship coach," not a therapist.
2. **Privacy by default**: Journals and reflections are private. Partners never see each other's Peter conversations or raw trait data. Nothing private reaches the partner — not even as blended themes; only items a user explicitly shares reach the "Us" space (constitution §8).
3. **Safety**: Crisis detection keywords trigger safety response with hotline numbers. Outbound moderation on all AI responses. Conflict First Aid is always free (safety tool, never gated).
4. **Loading UX**: Always use `<PeterLoading isLoading />` for loading states — never bare spinners or "Loading..." text.
5. **Subscription**: Free tier: 3 daily loops/week, 10 coach messages/day. Premium: $14.99/mo. Stripe not yet integrated (localStorage mock). Enforcement via `resolveEntitlements()`.

---

## API Route Map

| Method | Route | Purpose |
|---|---|---|
| POST | `/api/daily/session/start` | Create/resume today's session |
| POST | `/api/daily/session/morning-viewed` | "I'll do this today" → `morning_viewed` |
| POST | `/api/daily/session/complete` | Finish the day after the reflection chat |
| POST | `/api/daily/session/evening-checkin` | Light evening check-in |
| POST | `/api/peter/morning` | Morning story fallback |
| POST | `/api/peter/chat` | Evening conversation turn |
| GET/PATCH | `/api/me` | User profile |
| GET/PATCH | `/api/profile/traits` | Trait labels + feedback |
| POST | `/api/profile/analyze` | Trait inference (fire-and-forget) |
| GET | `/api/preferences` | User preferences |
| GET | `/api/conflicts/first-aid` | Personalized conflict guidance |
| GET | `/api/journeys/progress` | Journey completion state |
| GET | `/api/admin/kpis` | Admin dashboard metrics |

---

## Cross-Skill References

- **For database schema, RLS, and migrations**: see `sparq-db` skill
- **For Peter's personality, prompts, and copy**: see `sparq-peter` skill
- **For psychology modalities and content personalization**: see `sparq-psychology` skill
- **For UI components, design tokens, and animations**: see `sparq-ui` skill
- **For testing patterns and E2E infrastructure**: see `sparq-testing` skill

---

*For full database schema definitions and deeper architectural detail, see `references/architecture-overview.md`.*
