import { describe, expect, it } from 'vitest';
import { createD1Store } from '../src/store';
import { createTestDb } from './sqlite';

const DAY = 86_400;

describe('createD1Store', () => {
  it('stores nothing but a fingerprint and a time', () => {
    const { raw } = createTestDb();
    const columns = raw.prepare('PRAGMA table_info(claims)').all().map(c => c.name);
    expect(columns).toEqual(['fingerprint', 'claimed_at']);
  });

  it('allows one claim per fingerprint per 24 hours', async () => {
    const store = createD1Store(createTestDb().db);
    expect(await store.reserve('a', 1000, DAY, 10)).toEqual({ ok: true });
    expect(await store.reserve('a', 1000 + DAY - 1, DAY, 10)).toEqual({
      ok: false,
      reason: 'cooldown',
      nextClaimAt: 1000 + DAY,
    });
    expect(await store.reserve('a', 1000 + DAY, DAY, 10)).toEqual({ ok: true });
  });

  it('stops at the daily cap across everyone', async () => {
    const store = createD1Store(createTestDb().db);
    expect((await store.reserve('a', 1000, DAY, 2)).ok).toBe(true);
    expect((await store.reserve('b', 1001, DAY, 2)).ok).toBe(true);
    expect(await store.reserve('c', 1002, DAY, 2)).toEqual({ ok: false, reason: 'cap' });
    expect((await store.reserve('c', 1000 + DAY, DAY, 2)).ok).toBe(true);
  });

  it('releases a failed claim and reports the last claim inside the window', async () => {
    const store = createD1Store(createTestDb().db);
    await store.reserve('a', 1000, DAY, 10);
    expect(await store.lastClaim('a', 2000, DAY)).toBe(1000);
    expect(await store.lastClaim('a', 1000 + DAY, DAY)).toBeNull();
    await store.release('a', 1000);
    expect(await store.lastClaim('a', 2000, DAY)).toBeNull();
  });

  it('purges rows older than 24 hours', async () => {
    const { db, raw } = createTestDb();
    const store = createD1Store(db);
    await store.reserve('old', 1000, DAY, 10);
    await store.reserve('new', 5000, DAY, 10);
    expect(await store.purge(1000 + DAY, DAY)).toBe(1);
    expect(raw.prepare('SELECT fingerprint FROM claims').all()).toEqual([{ fingerprint: 'new' }]);
  });
});
