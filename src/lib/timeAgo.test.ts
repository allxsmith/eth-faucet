import { describe, expect, it } from 'vitest';
import { timeAgo } from './timeAgo';

describe('timeAgo', () => {
  it('says how long ago, in the biggest whole unit', () => {
    expect(timeAgo(1000, 1030)).toBe('just now');
    expect(timeAgo(1000, 1000 + 5 * 60 + 59)).toBe('5 min ago');
    expect(timeAgo(1000, 1000 + 3 * 3600)).toBe('3 h ago');
    expect(timeAgo(1000, 1000 + 2 * 86_400 + 10)).toBe('2 d ago');
  });

  it('never says a time is in the future', () => {
    expect(timeAgo(2000, 1000)).toBe('just now');
  });
});
