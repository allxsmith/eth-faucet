import { describe, expect, it } from 'vitest';
import { hasSeenPitch, markPitchSeen } from './pitch';

describe('pitch storage', () => {
  it('starts unseen and remembers once marked', () => {
    expect(hasSeenPitch()).toBe(false);
    markPitchSeen();
    expect(hasSeenPitch()).toBe(true);
  });

  it('treats blocked storage as unseen without throwing', () => {
    const blocked = {
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => {
        throw new Error('blocked');
      },
    };
    expect(hasSeenPitch(blocked)).toBe(false);
    expect(() => markPitchSeen(blocked)).not.toThrow();
  });
});
