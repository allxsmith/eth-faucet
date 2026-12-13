import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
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
});

describe('HeroSection', () => {
  it('keeps a gap between the title and the subtitle when the title wraps', () => {
    render(<HeroSection>card</HeroSection>);
    // Bulma pulls a subtitle up under a title unless the title is spaced.
    expect(screen.getByRole('heading', { level: 1 })).toHaveClass('is-spaced');
  });

  it('has a phone-only button that links to the claim card', () => {
    render(<HeroSection>card</HeroSection>);
    const button = screen.getByRole('link', { name: /claim 1 sepolia eth/i });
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
    const button = screen.getByRole('link', { name: /claim 1 sepolia eth/i });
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
    const link = screen.getByRole('link', { name: /claim 1 sepolia eth/i });
    expect(fireEvent.click(link, { metaKey: true })).toBe(true);
    expect(fireEvent.click(link, { ctrlKey: true })).toBe(true);
    expect(scrolled).toHaveLength(0);
  });

  it('leaves the link to the browser when the card is missing', () => {
    render(<HeroSection>card</HeroSection>);
    const followed = fireEvent.click(screen.getByRole('link', { name: /claim 1 sepolia eth/i }));
    expect(followed).toBe(true);
    expect(scrolled).toHaveLength(0);
  });
});
