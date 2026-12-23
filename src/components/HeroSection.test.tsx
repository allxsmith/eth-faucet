import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { HeroSection } from './HeroSection';

/** Stand-in for the claim card: its anchor and its focusable heading. */
function FakeCard() {
  return (
    <div id="claim">
      <h2 id="claim-title" tabIndex={-1}>
        Claim card
      </h2>
    </div>
  );
}

const originalScrollIntoView = Element.prototype.scrollIntoView;
let scrolled: Element[] = [];

beforeEach(() => {
  scrolled = [];
  Element.prototype.scrollIntoView = vi.fn(function (this: Element) {
    scrolled.push(this);
  });
});

afterEach(() => {
  Element.prototype.scrollIntoView = originalScrollIntoView;
  vi.unstubAllGlobals();
  window.history.replaceState(null, '', '/');
});

/**
 * A stand-in IntersectionObserver (jsdom has none, and bestax's Reveal shows
 * its content at once without one). `showAll` reports every observed element
 * as fully in view, as when the card scrolls onto the screen.
 */
function stubIntersectionObserver() {
  const observers: { callback: IntersectionObserverCallback; nodes: Element[] }[] = [];
  vi.stubGlobal(
    'IntersectionObserver',
    class {
      private entry: { callback: IntersectionObserverCallback; nodes: Element[] };
      constructor(callback: IntersectionObserverCallback) {
        this.entry = { callback, nodes: [] };
        observers.push(this.entry);
      }
      observe(node: Element) {
        this.entry.nodes.push(node);
      }
      unobserve(node: Element) {
        this.entry.nodes = this.entry.nodes.filter(each => each !== node);
      }
      disconnect() {
        this.entry.nodes = [];
      }
    }
  );
  return {
    /**
     * Reports the top fifth of the card in view on a tall phone (390 by 844),
     * as when it peeks in under the whale before the visitor scrolls.
     */
    peek() {
      const box = { x: 0, y: 724, top: 724, left: 0, right: 390, bottom: 1324, width: 390, height: 600 };
      const seen = { ...box, bottom: 844, height: 120 };
      for (const { callback, nodes } of observers) {
        for (const target of nodes) {
          callback(
            [
              {
                target,
                isIntersecting: true,
                intersectionRatio: 0.2,
                boundingClientRect: box as DOMRectReadOnly,
                intersectionRect: seen as DOMRectReadOnly,
                rootBounds: { width: 390, height: 844 } as DOMRectReadOnly,
                time: 0,
              },
            ],
            {} as IntersectionObserver
          );
        }
      }
    },
    showAll() {
      for (const { callback, nodes } of observers) {
        for (const target of nodes) {
          const rect = target.getBoundingClientRect();
          callback(
            [{ target, isIntersecting: true, intersectionRatio: 1, boundingClientRect: rect, intersectionRect: rect, rootBounds: null, time: 0 }],
            {} as IntersectionObserver
          );
        }
      }
    },
  };
}

const claimButton = () => screen.getByRole('link', { name: /claim 2\.5 sepolia eth/i });

describe('HeroSection', () => {
  it('keeps a gap between the title and the subtitle when the title wraps', () => {
    render(<HeroSection>card</HeroSection>);
    // Bulma pulls a subtitle up under a title unless the title is spaced.
    expect(screen.getByRole('heading', { level: 1 })).toHaveClass('is-spaced');
  });

  it('has a phone-only button that links to the claim card', () => {
    render(<HeroSection>card</HeroSection>);
    const button = screen.getByRole('link', { name: /claim 2\.5 sepolia eth/i });
    expect(button).toHaveAttribute('href', '#claim');
    // Bulma hides it from the tablet breakpoint up, so desktop is unchanged.
    expect(button).toHaveClass('is-hidden-tablet');
  });

  it('scrolls to the claim card and moves focus to its heading when tapped', () => {
    render(
      <HeroSection>
        <FakeCard />
      </HeroSection>
    );
    const button = screen.getByRole('link', { name: /claim 2\.5 sepolia eth/i });
    const notFollowed = fireEvent.click(button);
    expect(notFollowed).toBe(false);
    expect(scrolled).toHaveLength(1);
    expect(scrolled[0]).toHaveAttribute('id', 'claim');
    expect(screen.getByRole('heading', { name: 'Claim card' })).toHaveFocus();
  });

  it('leaves a Cmd or Ctrl click to the browser, for a new tab', () => {
    render(
      <HeroSection>
        <FakeCard />
      </HeroSection>
    );
    const link = screen.getByRole('link', { name: /claim 2\.5 sepolia eth/i });
    expect(fireEvent.click(link, { metaKey: true })).toBe(true);
    expect(fireEvent.click(link, { ctrlKey: true })).toBe(true);
    expect(scrolled).toHaveLength(0);
  });

  it('leaves the link to the browser when the card is missing', () => {
    render(<HeroSection>card</HeroSection>);
    const followed = fireEvent.click(screen.getByRole('link', { name: /claim 2\.5 sepolia eth/i }));
    expect(followed).toBe(true);
    expect(scrolled).toHaveLength(0);
  });

  describe('the hidden claim card on phones', () => {
    it('keeps the card in a Reveal, hidden until it comes into view, and the button until then', async () => {
      const view = stubIntersectionObserver();
      render(
        <HeroSection>
          <FakeCard />
        </HeroSection>
      );
      const reveal = document.getElementById('claim-reveal');
      expect(reveal).toContainElement(document.getElementById('claim'));
      expect(reveal).toHaveClass('reveal-fade-up');
      expect(reveal).not.toHaveClass('is-revealed');
      expect(claimButton()).not.toHaveClass('is-spent');

      act(() => view.showAll());
      expect(reveal).toHaveClass('is-revealed');
      // Revealed once for good: the button fades out (index.css hides it).
      await waitFor(() => expect(claimButton()).toHaveClass('is-spent'));
    });

    it('reveals the card when the button takes the page down to it', async () => {
      const view = stubIntersectionObserver();
      render(
        <HeroSection>
          <FakeCard />
        </HeroSection>
      );
      fireEvent.click(claimButton());
      expect(scrolled[0]).toHaveAttribute('id', 'claim');
      // The scroll brings the card into view, which reveals it.
      act(() => view.showAll());
      expect(document.getElementById('claim-reveal')).toHaveClass('is-revealed');
      await waitFor(() => expect(claimButton()).toHaveClass('is-spent'));
    });

    it('keeps the card hidden while it only peeks in, until the visitor scrolls', async () => {
      const view = stubIntersectionObserver();
      render(
        <HeroSection>
          <FakeCard />
        </HeroSection>
      );
      const reveal = document.getElementById('claim-reveal');
      // On a tall phone the top of the card shows under the whale at first.
      act(() => view.peek());
      expect(reveal).not.toHaveClass('is-revealed');
      expect(claimButton()).not.toHaveClass('is-spent');

      // Any scroll counts, and then that much of it is enough.
      act(() => {
        window.dispatchEvent(new Event('scroll'));
      });
      act(() => view.peek());
      expect(reveal).toHaveClass('is-revealed');
      await waitFor(() => expect(claimButton()).toHaveClass('is-spent'));
    });

    it('shows the card from the start, with no button, when the page opens at it', () => {
      // Back from GitHub or X sign-in, or a #claim link.
      window.history.replaceState(null, '', '/?auth=signed_in#claim');
      stubIntersectionObserver();
      render(
        <HeroSection>
          <FakeCard />
        </HeroSection>
      );
      expect(document.getElementById('claim-reveal')).toBeNull();
      expect(document.getElementById('claim')).toBeInTheDocument();
      expect(claimButton()).toHaveClass('is-spent');
    });

    it('shows the card at once where the browser has no IntersectionObserver', async () => {
      render(
        <HeroSection>
          <FakeCard />
        </HeroSection>
      );
      expect(document.getElementById('claim-reveal')).toHaveClass('is-revealed');
      await waitFor(() => expect(claimButton()).toHaveClass('is-spent'));
    });
  });
});

describe('HeroSection fun', () => {
  it('makes the whale a trick button and keeps the claim card ahead of the hidden stars', () => {
    render(<HeroSection><button type="button">Claim</button></HeroSection>);
    expect(screen.getByRole('button', { name: /make the whale do a trick/i })).toBeInTheDocument();
    const claim = screen.getByRole('button', { name: 'Claim' });
    const star = screen.getByRole('button', { name: /gold star/i });
    // Keyboard users reach the claim form before any star.
    expect(claim.compareDocumentPosition(star) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
});
