import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { fakeFaucet } from '../stories/fakeFaucet';
import { focusedElement } from '../stories/play';
import { ClaimCard } from './ClaimCard';

/**
 * jsdom lays nothing out, so every element reports a zero box. These tests
 * put the claim card a screen down, as it sits under the hero on a phone,
 * and watch where the card asks the browser to scroll.
 */
let scrolls: { element: Element; options: ScrollIntoViewOptions }[] = [];
const originalScrollIntoView = Element.prototype.scrollIntoView;

beforeEach(() => {
  scrolls = [];
  Element.prototype.scrollIntoView = function (this: Element, options?: boolean | ScrollIntoViewOptions) {
    scrolls.push({ element: this, options: options as ScrollIntoViewOptions });
  };
  // Below the fold: anything inside the card starts under the window.
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
    const below = this.closest('#claim') ? window.innerHeight + 300 : 0;
    return { top: below, bottom: below + 60 } as DOMRect;
  });
});

afterEach(() => {
  vi.restoreAllMocks();
  Element.prototype.scrollIntoView = originalScrollIntoView;
  window.history.replaceState(null, '', '/');
});

function openAt(url: string) {
  window.history.replaceState(null, '', url);
}

describe('ClaimCard on a phone', () => {
  it('scrolls to the card and focuses the message when GitHub sends someone back after a refusal', async () => {
    openAt('/?auth=cooldown&provider=github#claim');
    render(<ClaimCard client={fakeFaucet({})} onClaimed={() => {}} />);
    const message = await screen.findByText(/already claimed in the last 24 hours/i);
    // Focus sits on the message's box, so a screen reader reads it first.
    await waitFor(() => expect(focusedElement()).toContainElement(message));
    expect(scrolls).toHaveLength(1);
    expect(scrolls[0].element).toHaveAttribute('id', 'claim');
    // The page opening at its anchor jumps there, it doesn't glide.
    expect(scrolls[0].options).toEqual({ block: 'start', behavior: 'auto' });
    // The sign-in status is cleared from the address; the anchor stays.
    expect(window.location.search).toBe('');
    expect(window.location.hash).toBe('#claim');
  });

  it('scrolls to the card after a successful sign-in', async () => {
    openAt('/?auth=ok&provider=x#claim');
    render(<ClaimCard client={fakeFaucet({ signedIn: 'x' })} onClaimed={() => {}} />);
    await screen.findByText(/verified with your x premium account/i);
    await waitFor(() => expect(scrolls.map(s => s.element.id)).toEqual(['claim']));
  });

  it('waits for the sign-in buttons before scrolling, so the card is its full height', async () => {
    openAt('/?auth=error&provider=x#claim');
    render(<ClaimCard client={fakeFaucet({ statusPending: true })} onClaimed={() => {}} />);
    await screen.findByText(/sign-in didn.t finish/i);
    await new Promise(resolve => setTimeout(resolve, 50));
    expect(scrolls).toHaveLength(0);
  });

  it("doesn't move the page on a plain visit", async () => {
    render(<ClaimCard client={fakeFaucet({})} onClaimed={() => {}} />);
    await screen.findByRole('button', { name: /github pro/i });
    await new Promise(resolve => setTimeout(resolve, 50));
    expect(scrolls).toHaveLength(0);
  });

  it("doesn't move the page when the card is already on screen", async () => {
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue({ top: 100, bottom: 200 } as DOMRect);
    openAt('/?auth=cooldown&provider=github#claim');
    render(<ClaimCard client={fakeFaucet({})} onClaimed={() => {}} />);
    const message = await screen.findByText(/already claimed in the last 24 hours/i);
    await waitFor(() => expect(focusedElement()).toContainElement(message));
    expect(scrolls).toHaveLength(0);
  });

  it('brings a failed ENS sign-in message into view, leaving focus alone', async () => {
    const user = userEvent.setup();
    render(<ClaimCard client={fakeFaucet({ ens: 'rate_limited' })} onClaimed={() => {}} />);
    await user.click(await screen.findByRole('button', { name: /ens name/i }));
    await user.type(screen.getByLabelText(/your \.eth name/i), 'whale.eth');
    await user.click(screen.getByRole('button', { name: /sign with my wallet/i }));
    const alert = await screen.findByRole('alert');
    await waitFor(() => expect(scrolls.map(s => s.element)).toContain(alert));
    expect(scrolls.at(-1)?.options.block).toBe('center');
    expect(alert).not.toHaveFocus();
  });

  it("scrolls to a bare #claim link only when the card's title is off screen", async () => {
    openAt('/#claim');
    render(<ClaimCard client={fakeFaucet({})} onClaimed={() => {}} />);
    await screen.findByRole('button', { name: /github pro/i });
    await waitFor(() => expect(scrolls.map(s => s.element.id)).toEqual(['claim']));
  });

  it('brings the same refused claim message back into view on a second try', async () => {
    const user = userEvent.setup();
    render(<ClaimCard client={fakeFaucet({ signedIn: 'github', claim: 'cooldown' })} onClaimed={() => {}} />);
    const input = await screen.findByLabelText(/sepolia address or ens name/i);
    await waitFor(() => expect(input).toBeEnabled());
    await user.type(input, '0x' + '1'.repeat(40));
    const send = screen.getByRole('button', { name: /send me/i });
    await user.click(send);
    const alert = await screen.findByRole('alert');
    await waitFor(() => expect(scrolls.filter(s => s.element === alert)).toHaveLength(1));
    await waitFor(() => expect(send).toBeEnabled());
    await user.click(send);
    await waitFor(() =>
      expect(scrolls.filter(s => s.element.getAttribute('role') === 'alert')).toHaveLength(2)
    );
  });

  it('brings a refused claim message into view', async () => {
    const user = userEvent.setup();
    render(<ClaimCard client={fakeFaucet({ signedIn: 'github', claim: 'cooldown' })} onClaimed={() => {}} />);
    const input = await screen.findByLabelText(/sepolia address or ens name/i);
    await waitFor(() => expect(input).toBeEnabled());
    await user.type(input, '0x' + '1'.repeat(40));
    await user.click(screen.getByRole('button', { name: /send me/i }));
    const alert = await screen.findByRole('alert');
    await waitFor(() => expect(scrolls.map(s => s.element)).toContain(alert));
  });
});
