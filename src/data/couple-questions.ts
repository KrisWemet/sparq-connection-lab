/**
 * "Same question, two answers" — one question a day for linked couples,
 * answered privately and opened only if both partners choose to.
 *
 * Launch rule (proposal, 2026-11-30): light and warm only. Nothing that
 * invites scorekeeping, comparison, old hurts or a verdict on the partner.
 * Fourth-grade reading level. Ids are stored with answers, so never reuse
 * or rename one — add new questions with new ids.
 */
export interface CoupleQuestion {
  id: string;
  prompt: string;
}

export const COUPLE_QUESTIONS: CoupleQuestion[] = [
  { id: 'us-laugh', prompt: 'What’s something we do that still makes you laugh?' },
  { id: 'us-week-moment', prompt: 'What’s a moment from this week you’d happily live again?' },
  { id: 'us-free-day', prompt: 'Where would you take us for one perfect, free day?' },
  { id: 'us-never-change', prompt: 'What’s one thing about us you hope never changes?' },
  { id: 'us-grown', prompt: 'What’s a small way we’ve grown this year?' },
  { id: 'us-cozy-night', prompt: 'What does a cozy night in look like for us?' },
  { id: 'us-song', prompt: 'What song feels like it belongs to us?' },
  { id: 'us-small-habit', prompt: 'What’s a small habit of ours that you love?' },
  { id: 'us-shared-meal', prompt: 'What meal would you love to share with me right now?' },
  { id: 'us-outing', prompt: 'What’s a trip or outing of ours you still think about?' },
  { id: 'us-good-team', prompt: 'When did we feel like a good team lately?' },
  { id: 'us-proud', prompt: 'What’s something we did together that you’re proud of?' },
  { id: 'us-try-this-month', prompt: 'What’s one small thing you’d love us to try this month?' },
  { id: 'us-inside-joke', prompt: 'What’s an inside joke you never want to lose?' },
  { id: 'us-season', prompt: 'Which season feels most like us?' },
  { id: 'us-kind-thing', prompt: 'What’s a kind thing from our days together that you still remember?' },
  { id: 'us-slow-morning', prompt: 'What would a perfect slow morning together look like?' },
  { id: 'us-our-place', prompt: 'What place feels like “ours”?' },
  { id: 'us-early-days', prompt: 'What do you smile about from our early days?' },
  { id: 'us-five-years', prompt: 'What’s one thing you hope we’re still doing in five years?' },
  { id: 'us-movie-title', prompt: 'If our story were a movie, what would it be called?' },
  { id: 'us-feels-like-home', prompt: 'What feels like home when we’re together?' },
  { id: 'us-little-adventure', prompt: 'What’s a little adventure you’d like us to have?' },
  { id: 'us-thankful-today', prompt: 'What’s one thing about us you felt thankful for today?' },
  { id: 'us-silliest', prompt: 'What’s the silliest thing we’ve done together?' },
  { id: 'us-playful-side', prompt: 'What brings out our playful side?' },
  { id: 'us-sunday', prompt: 'What’s your favorite way for us to spend a Sunday?' },
  { id: 'us-one-word', prompt: 'What one word would you use for us this week?' },
  { id: 'us-learned', prompt: 'What’s something good you’ve picked up from being with me?' },
  { id: 'us-small-celebration', prompt: 'What’s something small we could celebrate this week?' },
];
