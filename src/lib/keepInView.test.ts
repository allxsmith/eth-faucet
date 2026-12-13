import { afterEach, describe, expect, it, vi } from 'vitest';
import { arrivedAtClaim, goToClaim, isInView, keepInView } from './keepInView';

/** An element that reports the given top and bottom, as a laid-out page would. */
function placed(top: number, bottom: number): HTMLElement {
  const element = document.createElement('div');
  element.getBoundingClientRect = () => ({ top, bottom }) as DOMRect;
  element.scrollIntoView = vi.fn();
  return element;
}

function reduceMotion(reduce: boolean) {
  vi.spyOn(window, 'matchMedia').mockImplementation(
    query => ({ matches: reduce && query.includes('reduce'), media: query }) as MediaQueryList
  );
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('arrivedAtClaim', () => {
  it('is true back from GitHub or X sign-in and on #claim links', () => {
    expect(arrivedAtClaim({ search: '?auth=cooldown&provider=github', hash: '#claim' })).toBe(true);
    expect(arrivedAtClaim({ search: '?auth=ok&provider=x', hash: '' })).toBe(true);
    expect(arrivedAtClaim({ search: '', hash: '#claim' })).toBe(true);
  });

  it('is false on a reload or Back, where the browser restores the scroll', () => {
    expect(arrivedAtClaim({ search: '', hash: '#claim' }, 'reload')).toBe(false);
    expect(arrivedAtClaim({ search: '', hash: '#claim' }, 'back_forward')).toBe(false);
    expect(arrivedAtClaim({ search: '?auth=ok', hash: '#claim' }, 'navigate')).toBe(true);
  });

  it('is false on a plain visit or another anchor', () => {
    expect(arrivedAtClaim({ search: '', hash: '' })).toBe(false);
    expect(arrivedAtClaim({ search: '?utm_source=x', hash: '#privacy' })).toBe(false);
  });
});

describe('keepInView', () => {
  it('leaves the page alone when the element is already on screen', () => {
    const element = placed(100, 300);
    expect(isInView(element)).toBe(true);
    expect(keepInView(element)).toBe(false);
    expect(element.scrollIntoView).not.toHaveBeenCalled();
  });

  it('scrolls an element below the fold into view, gliding by default', () => {
    reduceMotion(false);
    const element = placed(window.innerHeight + 200, window.innerHeight + 260);
    expect(keepInView(element, { block: 'center' })).toBe(true);
    expect(element.scrollIntoView).toHaveBeenCalledWith({ block: 'center', behavior: 'smooth' });
  });

  it('scrolls an element above the screen too', () => {
    reduceMotion(false);
    const element = placed(-400, -340);
    keepInView(element);
    expect(element.scrollIntoView).toHaveBeenCalledWith({ block: 'nearest', behavior: 'smooth' });
  });

  it('jumps instead of gliding when the person asked for less motion', () => {
    reduceMotion(true);
    const element = placed(window.innerHeight + 200, window.innerHeight + 260);
    keepInView(element);
    expect(element.scrollIntoView).toHaveBeenCalledWith({ block: 'nearest', behavior: 'auto' });
  });

  it('jumps when asked not to glide', () => {
    reduceMotion(false);
    const element = placed(window.innerHeight + 200, window.innerHeight + 260);
    keepInView(element, { block: 'start', smooth: false });
    expect(element.scrollIntoView).toHaveBeenCalledWith({ block: 'start', behavior: 'auto' });
  });

  it('moves the target when a different element is out of view', () => {
    const card = placed(500, 1500);
    const message = placed(100, 160);
    expect(keepInView(card, { block: 'start' }, message)).toBe(false);
    const hidden = placed(window.innerHeight + 10, window.innerHeight + 70);
    expect(keepInView(card, { block: 'start' }, hidden)).toBe(true);
    expect(card.scrollIntoView).toHaveBeenCalledTimes(1);
  });

  it('does nothing without an element', () => {
    expect(keepInView(null)).toBe(false);
  });
});

describe('goToClaim', () => {
  afterEach(() => {
    document.body.innerHTML = '';
  });

  function drawCard() {
    document.body.innerHTML = '<div id="claim"><h2 id="claim-title" tabindex="-1">Claim</h2></div>';
    const card = document.getElementById('claim')!;
    card.scrollIntoView = vi.fn();
    return card;
  }

  it('glides the card to the top and focuses its heading', () => {
    const card = drawCard();
    expect(goToClaim()).toBe(true);
    expect(card.scrollIntoView).toHaveBeenCalledWith({ block: 'start', behavior: 'smooth' });
    expect(document.activeElement).toHaveAttribute('id', 'claim-title');
  });

  it('jumps instead of gliding when the person asked for less motion', () => {
    const card = drawCard();
    const matchMedia = window.matchMedia;
    window.matchMedia = vi.fn().mockReturnValue({ matches: true }) as unknown as typeof window.matchMedia;
    try {
      goToClaim();
    } finally {
      window.matchMedia = matchMedia;
    }
    expect(card.scrollIntoView).toHaveBeenCalledWith({ block: 'start', behavior: 'auto' });
  });

  it('is false when the card is not on the page', () => {
    expect(goToClaim()).toBe(false);
  });
});
