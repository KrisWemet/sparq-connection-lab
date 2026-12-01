/**
 * The Time Out button: a calm-down tool one tap away on signed-in pages.
 * On pages with the bottom nav it sits beside the nav (so it never covers a
 * card); elsewhere TimeOutOverlay floats it in the corner. Both open the same
 * overlay through this event.
 */

// Pages where the button would cover a form or repeat a calm-down tool the
// page already has, plus account and legal pages, where it covered controls
// like "Sign out" and isn't a moment anyone needs a time out.
export const TIME_OUT_HIDDEN_ON = new Set([
  '/', '/login', '/signup', '/onboarding', '/forgot-password', '/reset-password',
  '/help-now', '/how-sparq-works', '/conflict-first-aid',
  '/settings', '/profile', '/subscription', '/trust-center', '/privacy', '/terms',
]);

export const OPEN_TIME_OUT_EVENT = 'sparq:open-time-out';

export function openTimeOut() {
  window.dispatchEvent(new Event(OPEN_TIME_OUT_EVENT));
}
