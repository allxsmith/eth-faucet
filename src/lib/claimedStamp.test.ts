import { afterEach, describe, expect, it } from 'vitest';
import { claimedUntil, clearClaimed, markClaimed } from './claimedStamp';

afterEach(() => clearClaimed());

describe('claimedStamp', () => {
  it('keeps only the end time, and forgets it once it has passed', () => {
    expect(claimedUntil(1_000)).toBeNull();
    markClaimed(87_400);
    expect(window.localStorage.getItem('cwf_claimed_until')).toBe('87400');
    expect(claimedUntil(1_000)).toBe(87_400);
    expect(claimedUntil(87_400)).toBeNull();
    expect(window.localStorage.getItem('cwf_claimed_until')).toBeNull();
  });

  it('ignores a value that is not a time', () => {
    window.localStorage.setItem('cwf_claimed_until', 'whale');
    expect(claimedUntil(1_000)).toBeNull();
  });
});
