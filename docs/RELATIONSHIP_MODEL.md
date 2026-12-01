# Relationship Model & Private/Shared Boundary

**Constitution steps:** §14.7 · implements §7, §8, §12
**Migrations:** `supabase/migrations/20260930130000_relationship_model.sql`, `20261130100000_us_requires_mutual_link.sql`
**Boundary check:** `supabase/tests/rls_boundaries.sql` (rolls itself back; unlink cases added 2026-11-30; last run on live 2026-12-01 after applying `us_requires_mutual_link`, all blocked as expected)

Core question (§7): *what happens between these two people, and where does each person have agency?*

## Layers

| Layer (§7) | Where | Who can read | Who can write |
|---|---|---|---|
| **Me & You** — each partner's Person Model | `profile_traits`, `memories`, `self_discoveries`, `experiments`, `reflections`, `daily_sessions`, … | Owner only (RLS `auth.uid() = user_id`) | Owner only |
| **Us** — shared values, rituals, agreements, memories, discoveries a partner chose to share | `shared_items` in a `couple_spaces` row | Both members | Author only (insert/delete); never edited by the other |
| **Interaction cycles** — pursue/withdraw, missed bids… named without blame | `interaction_cycles` | Both members | Both members; a cycle is **confirmed only when both** have confirmed it |
| **Connection & Repair** | `interaction_cycles.what_helps` + `shared_items` kind `repair` | Both | Both |
| **Relationship trajectory** | Derived at read time from `shared_items` / confirmed cycles over time | Both | — |

## Rules (enforced in data access, not prompts — §12)

1. **Nothing crosses from private to shared without an explicit action by its author.** The only way into `shared_items` is an insert where `author_id = auth.uid()`.
2. **A couple space exists only for a mutual link.** `ensure_couple_space()` (SECURITY DEFINER, only acts on the caller's own link) checks that both profiles point at each other. Clients cannot insert spaces. Reads of `couple_spaces`, `shared_items` and `interaction_cycles`, new shares and cycle changes all go through `is_linked_couple_space()` (SECURITY DEFINER), which checks the same mutual link, so a former or one-sided partner can't reach the space even by id. (Un-sharing stays author-only; it also needs the read rule to find the row.)
   - **After an unlink (Chris, 2026-11-30): hidden from both.** Neither person can read or add to "Us". The rows are kept, and if the same two people link again, the same space and everything in it come back. Each author still gets their own shared items in Download my data. A new partner gets a new, empty space.
3. **Private knowledge may shape how Peter helps a user communicate; it never becomes something Peter says *for* them** (§8). Shared-space code paths use only `shared_items` and cycles.
4. **Both perspectives survive.** Items are authored, never merged; Shared Peter facilitates, it doesn't decide whose account is true.

## Removed in this step

- **Automatic partner synthesis** (`daily/session/complete.ts`): blended both partners' private evening reflections into shared text with no explicit sharing. (It never actually ran — RLS blocked reading the partner's session — but the design violated §8.) `partner_syntheses` is deprecated.
- **`/api/profile/traits?include_partner=true`**: returned a partner's private trait hypotheses to the other partner (also blocked by RLS in practice). The response now always carries an empty `partner_traits`.

## API

- `GET/POST/DELETE /api/couple` — shared space and items (kinds: discovery, appreciation, need, value, ritual, agreement, memory, repair).
- `POST/PATCH /api/couple/cycles` — propose a cycle; confirm or retire it.

## Shared Peter (constitution step 8)

- **"Keep it private, or help me put it into words"** — after a user writes a private discovery (weekly mirror answer, Day-30 conclusion), `SharePrompt` offers two choices. Private is the default. "Help me share it" calls `/api/peter/share-draft`, which drafts a first-person message from *their own words* and stores nothing. The user edits it and only then taps Share (`POST /api/couple`). Renders only for linked couples.
- **`/us` — your shared space:** what each partner shared (labeled You / partner name), share an appreciation / need / something I noticed, un-share your own items, and name interaction cycles that become "ours" only when both agree.
- **Shared Peter question** (`/api/peter/shared-reflect`): one question for the couple to talk about, built only from `shared_items` + cycles. Authors are passed to the model as Partner 1 / Partner 2 so neither account is ranked; the prompt forbids taking sides or guessing beyond what was shared.
- Tests: `tests/shared-peter.test.ts` asserts Shared Peter reads only `shared_items`/`interaction_cycles` (select only) and share drafts write nothing.

## Same question, two answers ("Open together", 2026-12-01)

**Migration:** `supabase/migrations/20261201120000_couple_answers.sql` · **API:** `GET/POST /api/couple/question` · **UI:** `src/components/shared/CoupleQuestionCard.tsx` (dashboard from day 2, `/daily-growth` home in place of Favorite Us, `/us` with the opened history) · **Questions:** `src/data/couple-questions.ts` (light and warm only).

- Linked partners get the same question each day (picked by couple space and local date). Each answers privately in `couple_answers`; **Keep it private** is the default.
- A partner can read an answer only when **both** answers for that day have `open_together = true` **and** the link is still mutual. Enforced by RLS through `couple_answers_both_open()` and `couple_space_is_live()` (`SECURITY DEFINER`, so the policy can look at the other row without recursing).
- A partner can never tell "kept private" from "not answered". The only signal before a reveal is `couple_partner_waiting()`: true only after the partner tapped Open together themselves. The button says so.
- Once both are open, the words are locked (a trigger refuses body changes). Taking an answer back (`open_together = false`) is always allowed and hides both answers again.
- Unlinking hides every pair, and no new answers can be written in that space.
- Events are aggregate only: `couple_answer_saved`, `couple_answer_opened`, `couple_answer_withdrawn`, `couple_answers_revealed`.
- Checked on a local Postgres with stand-in auth (2026-12-01): partner blocked before both open, both visible after, private indistinguishable from unanswered, words locked, take-back hides both, outsider and forged writes refused, unlink hides all.
- **Applied to the live project 2026-12-01** (Chris's OK). The same boundary check ran on the live schema inside a block that rolls itself back (the `rls_boundaries.sql` pattern): every case as expected, and nothing persisted. The Supabase advisor flags the three helpers as callable by signed-in users; that is intended (RLS needs them, and each answers only about the caller's own space).
