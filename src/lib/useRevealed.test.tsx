import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { useRevealed } from './useRevealed';

/** A stand-in for bestax Reveal's element, as it renders before mounting. */
function revealElement(): HTMLDivElement {
  const node = document.createElement('div');
  node.id = 'watched';
  node.className = 'reveal is-revealed';
  document.body.append(node);
  return node;
}

/** Lets the MutationObserver's callback run. */
const settle = () => act(() => Promise.resolve());

afterEach(() => {
  document.getElementById('watched')?.remove();
});

describe('useRevealed', () => {
  it('turns true once the element is revealed with its animation, and stays true', async () => {
    const node = revealElement();
    const { result } = renderHook(() => useRevealed('watched'));
    expect(result.current).toBe(false);

    // Mounted: hidden, waiting to come into view.
    node.className = 'reveal reveal-fade-up';
    await settle();
    expect(result.current).toBe(false);

    node.className = 'reveal reveal-fade-up is-revealed';
    await settle();
    expect(result.current).toBe(true);

    node.className = 'reveal reveal-fade-up';
    await settle();
    expect(result.current).toBe(true);
  });

  it("doesn't count a reveal with no animation, as with reduced motion", async () => {
    const node = revealElement();
    const { result } = renderHook(() => useRevealed('watched'));
    node.className = 'reveal is-revealed';
    node.setAttribute('class', 'reveal is-revealed');
    await settle();
    expect(result.current).toBe(false);
  });

  it('watches nothing when told not to, or when the element is missing', async () => {
    const node = revealElement();
    const { result } = renderHook(() => useRevealed('watched', false));
    node.className = 'reveal reveal-fade-up is-revealed';
    await settle();
    expect(result.current).toBe(false);

    const missing = renderHook(() => useRevealed('nowhere'));
    expect(missing.result.current).toBe(false);
  });
});
