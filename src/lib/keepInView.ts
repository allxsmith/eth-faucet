/**
 * Keeping the claim card on screen.
 *
 * GitHub and X send people back to `/?auth=…#claim`, but the browser looks
 * for `#claim` before React has drawn the card, finds nothing and leaves the
 * page at the top. On a phone the card sits below the hero, so the message
 * about the sign-in is out of sight. These helpers do the scroll by hand once
 * the card is there, and keep error messages in view the same way.
 */

/** True when the person asked their system for less motion. */
export function prefersReducedMotion(): boolean {
  return typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/** True when all of the element is inside the window. */
export function isInView(element: Element): boolean {
  const rect = element.getBoundingClientRect();
  const height = window.innerHeight || document.documentElement.clientHeight;
  return rect.top >= 0 && rect.bottom <= height;
}

/** How this page load began: 'navigate', 'reload' or 'back_forward'. */
export function navigationType(): string {
  const entry = performance.getEntriesByType?.('navigation')[0] as PerformanceNavigationTiming | undefined;
  return entry?.type ?? 'navigate';
}

/**
 * Whether the page was opened at the claim card: back from GitHub or X
 * sign-in (the worker adds `?auth=…` and `#claim`), or a `#claim` link.
 * A reload or Back keeps `#claim` in the address but the browser puts the
 * page back where the person left it, so those don't count.
 */
export function arrivedAtClaim(
  location: Pick<Location, 'search' | 'hash'>,
  howLoaded: string = navigationType()
): boolean {
  if (howLoaded === 'reload' || howLoaded === 'back_forward') return false;
  return location.hash === '#claim' || new URLSearchParams(location.search).has('auth');
}

interface KeepInViewOptions {
  /** Where the element should end up when it has to move. */
  block?: ScrollLogicalPosition;
  /** Glide there, unless the person asked for less motion. Default true. */
  smooth?: boolean;
}

/**
 * Scrolls `target` into view when part of it is off screen, and leaves the
 * page alone when it's already showing. `check` is what has to be visible
 * (default: `target` itself), for when a small message decides whether a
 * bigger block moves.
 */
export function keepInView(
  target: Element | null,
  { block = 'nearest', smooth = true }: KeepInViewOptions = {},
  check: Element | null = target
): boolean {
  if (!target || !check || isInView(check)) return false;
  // jsdom and very old browsers have no scrollIntoView.
  if (typeof target.scrollIntoView !== 'function') return false;
  target.scrollIntoView({ block, behavior: smooth && !prefersReducedMotion() ? 'smooth' : 'auto' });
  return true;
}

/**
 * Takes the person to the claim card from the hero's phone button: glides
 * the card to the top of the screen (a jump when they asked for less motion)
 * and moves focus to its heading, so a screen reader or keyboard carries on
 * from there. Returns false when the card isn't on the page.
 */
export function goToClaim(): boolean {
  const card = document.getElementById('claim');
  if (!card) return false;
  // Always moves, even when the card is partly showing: the person asked to
  // go there. jsdom and very old browsers have no scrollIntoView.
  if (typeof card.scrollIntoView === 'function') {
    card.scrollIntoView({ block: 'start', behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
  }
  card.querySelector<HTMLElement>('#claim-title')?.focus({ preventScroll: true });
  return true;
}
