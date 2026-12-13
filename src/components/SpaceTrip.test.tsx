import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { SpaceTrip } from './SpaceTrip';

describe('SpaceTrip sky', () => {
  it('scatters its background stars unevenly, not in a grid', () => {
    render(<SpaceTrip scene="battle" onDone={() => undefined} />);
    const stars = Array.from(document.querySelectorAll('.space-trip-dust circle'));
    expect(stars.length).toBeGreaterThan(100);
    expect(document.querySelector('.space-trip-dust')).toHaveAttribute('aria-hidden', 'true');

    const xs = stars.map(star => parseFloat(star.getAttribute('cx') ?? '')).sort((a, b) => a - b);
    // Every star has its own spot, across the whole width...
    expect(new Set(xs).size).toBe(xs.length);
    expect(xs[0]).toBeLessThan(5);
    expect(xs[xs.length - 1]).toBeGreaterThan(95);
    // ...and the gaps between neighbours vary, as they would in a real sky.
    const gaps = xs.slice(1).map((x, i) => Number((x - xs[i]).toFixed(2)));
    expect(new Set(gaps).size).toBeGreaterThan(gaps.length / 2);
  });
});

describe('SpaceTrip words', () => {
  it('shows no words on screen but still tells screen readers where you are', () => {
    render(<SpaceTrip scene="earth" onDone={() => undefined} />);
    const trip = screen.getByRole('dialog', { name: 'Earth.' });
    // The caption is for screen readers only.
    expect(trip.querySelector('.space-trip-caption')).toHaveClass('is-sr-only');
    // Back to the faucet is a round X with an accessible name and no visible text.
    const back = screen.getByRole('button', { name: 'Back to the faucet' });
    expect(back).toHaveTextContent('');
  });
});
