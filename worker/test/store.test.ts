import { describe, expect, it } from 'vitest';
import { createD1Store, PAYOUT_HISTORY_HOURS, utcDay, utcHour } from '../src/store';
import { createTestDb } from './sqlite';

const DAY = 86_400;

describe('createD1Store', () => {
  it('stores nothing but a fingerprint and a time', () => {
    const { raw } = createTestDb();
    const columns = raw.prepare('PRAGMA table_info(claims)').all().map(c => c.name);
    expect(columns).toEqual(['fingerprint', 'claimed_at']);
  });

  it('keeps daily counts with nothing about a person in them', () => {
    const { raw } = createTestDb();
    const columns = raw.prepare('PRAGMA table_info(daily_counts)').all().map(c => c.name);
    expect(columns).toEqual(['bucket', 'day', 'count']);
  });

  it('keeps hourly payout totals with nothing about a person in them', () => {
    const { raw } = createTestDb();
    const columns = raw.prepare('PRAGMA table_info(hourly_payouts)').all().map(c => c.name);
    expect(columns).toEqual(['hour', 'payouts', 'eth']);
  });

  it('keeps the all-time totals as two sums with nothing about a person in them', () => {
    const { raw } = createTestDb();
    const columns = raw.prepare('PRAGMA table_info(payout_totals)').all().map(c => c.name);
    expect(columns).toEqual(['id', 'payouts', 'eth', 'through_hour']);
  });

  it('starts the all-time totals at the 46 claims paid before Dec 29, 2026, test sends left out', async () => {
    const { db, raw } = createTestDb();
    expect(raw.prepare('SELECT * FROM payout_totals').all()).toEqual([
      { id: 1, payouts: 46, eth: 107.5, through_hour: Date.UTC(2026, 11, 29) / 3_600_000 },
    ]);
    expect(await createD1Store(db).payoutTotals()).toEqual({ payouts: 46, eth: 107.5 });
  });

  it('adds the hours the start does not cover, and none that it does', async () => {
    const store = createD1Store(createTestDb().db);
    const start = Date.UTC(2026, 11, 29) / 1000;
    // Already in the 46: the live table holds these hours too.
    await store.recordPayout(start - 1, 2.5);
    expect(await store.payoutTotals()).toEqual({ payouts: 46, eth: 107.5 });
    await store.recordPayout(start, 2.5);
    await store.recordPayout(start + 1956, 2.5);
    expect(await store.payoutTotals()).toEqual({ payouts: 48, eth: 112.5 });
    // Real amounts, so a change of the drop size keeps the old ones right.
    await store.recordPayout(start + 86_400, 0.5);
    expect(await store.payoutTotals()).toEqual({ payouts: 49, eth: 113 });
  });

  it('keeps the all-time totals the same when the cron deletes old hours, however often it runs', async () => {
    const { db, raw } = createTestDb();
    const store = createD1Store(db);
    const start = Date.UTC(2026, 11, 29) / 1000;
    for (const day of [0, 1, 20, 40]) await store.recordPayout(start + day * DAY, 2.5);
    const all = { payouts: 50, eth: 117.5 };
    for (const day of [0, 31, 32, 32, 40, 60, 100]) {
      await store.purge(start + day * DAY + 5, DAY);
      expect(await store.payoutTotals()).toEqual(all);
    }
    expect(raw.prepare('SELECT * FROM hourly_payouts').all()).toEqual([]);
    await store.recordPayout(start + 100 * DAY, 2.5);
    expect(await store.payoutTotals()).toEqual({ payouts: 51, eth: 120 });
  });

  it('keeps every hour, and gives no total, when the totals row is missing', async () => {
    const { db, raw } = createTestDb();
    const store = createD1Store(db);
    const start = Date.UTC(2026, 11, 29) / 1000;
    await store.recordPayout(start, 2.5);
    raw.exec('DELETE FROM payout_totals');
    await store.purge(start + 40 * DAY, DAY);
    expect(raw.prepare('SELECT * FROM hourly_payouts').all()).toHaveLength(1);
    expect(await store.payoutTotals()).toBeNull();
  });

  it("keeps the old hours when adding them up fails, and still does the day's other deletes", async () => {
    const { db, raw } = createTestDb();
    const store = createD1Store(db);
    const start = Date.UTC(2026, 11, 29) / 1000;
    await store.recordPayout(start, 2.5);
    await store.takeMark('old', utcDay(start));
    await store.reserve('old', start, DAY, 10);
    const broken = createD1Store({
      prepare: sql => {
        if (sql.startsWith('UPDATE payout_totals')) throw new Error('d1 down');
        return db.prepare(sql);
      },
    });
    const later = start + 40 * DAY;
    await expect(broken.purge(later, DAY)).rejects.toThrow('d1 down');
    expect(raw.prepare('SELECT * FROM claims').all()).toEqual([]);
    expect(raw.prepare('SELECT * FROM daily_marks').all()).toEqual([]);
    expect(await store.payoutTotals()).toEqual({ payouts: 47, eth: 110 });
    await store.purge(later, DAY);
    expect(await store.payoutTotals()).toEqual({ payouts: 47, eth: 110 });
  });

  it("keeps only the faucet's own balance and when it was read", () => {
    const { raw } = createTestDb();
    const columns = raw.prepare('PRAGMA table_info(faucet_balance)').all().map(c => c.name);
    expect(columns).toEqual(['id', 'read_at', 'balance_wei']);
  });

  it('lets one request in the whole site read the balance per turn', async () => {
    const store = createD1Store(createTestDb().db);
    expect(await store.lastBalance()).toBeNull();
    expect(await store.claimBalanceRead(1000, 300)).toBe(true);
    expect(await store.claimBalanceRead(1000, 300)).toBe(false);
    expect(await store.claimBalanceRead(1299, 300)).toBe(false);
    await store.saveBalance(48_500_000_000_000_000_000n);
    expect(await store.lastBalance()).toBe(48_500_000_000_000_000_000n);
    expect(await store.claimBalanceRead(1300, 300)).toBe(true);
    // A turn whose read fails keeps the last balance.
    expect(await store.lastBalance()).toBe(48_500_000_000_000_000_000n);
  });

  it('counts the claims inside the window, everyone together', async () => {
    const store = createD1Store(createTestDb().db);
    await store.reserve('a', 1000, DAY, 10);
    await store.reserve('b', 5000, DAY, 10);
    expect(await store.claimsInWindow(5000, DAY)).toBe(2);
    expect(await store.claimsInWindow(1000 + DAY, DAY)).toBe(1);
  });

  it('adds payouts up per hour', async () => {
    const store = createD1Store(createTestDb().db);
    const hour = 500_000;
    await store.recordPayout(hour * 3600 + 5, 1);
    await store.recordPayout(hour * 3600 + 3599, 0.5);
    await store.recordPayout((hour + 1) * 3600, 1);
    expect(await store.payoutsSince(hour)).toEqual([
      { hour, payouts: 2, eth: 1.5 },
      { hour: hour + 1, payouts: 1, eth: 1 },
    ]);
    expect(await store.payoutsSince(hour + 1)).toEqual([{ hour: hour + 1, payouts: 1, eth: 1 }]);
  });

  it('keeps visitor counts as a hash, a bucket, a day and a count', () => {
    const { raw } = createTestDb();
    const columns = raw.prepare('PRAGMA table_info(visitor_counts)').all().map(c => c.name);
    expect(columns).toEqual(['visitor', 'bucket', 'day', 'count']);
  });

  it('counts each visitor up to its own limit, apart from other visitors and days', async () => {
    const { db } = createTestDb();
    const store = createD1Store(db);
    expect(await store.takeForVisitor('a', 'x_lookups', 200, 2)).toBe(true);
    expect(await store.takeForVisitor('a', 'x_lookups', 200, 2)).toBe(true);
    expect(await store.takeForVisitor('a', 'x_lookups', 200, 2)).toBe(false);
    expect(await store.takeForVisitor('a', 'ens_checks', 200, 2)).toBe(true);
    expect(await store.takeForVisitor('b', 'x_lookups', 200, 2)).toBe(true);
    expect(await store.takeForVisitor('a', 'x_lookups', 201, 2)).toBe(true);
    expect(await store.takeForVisitor('c', 'x_lookups', 200, 0)).toBe(false);
    await store.giveBackForVisitor('a', 'x_lookups', 200);
    expect(await store.takeForVisitor('a', 'x_lookups', 200, 2)).toBe(true);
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

  it('keeps only a fingerprint and a time for emails', () => {
    const { raw } = createTestDb();
    const columns = raw.prepare('PRAGMA table_info(email_claims)').all().map(c => c.name);
    expect(columns).toEqual(['fingerprint', 'claimed_at']);
  });

  it('allows one claim per email fingerprint per 24 hours, and gives a failed one back', async () => {
    const store = createD1Store(createTestDb().db);
    expect(await store.reserveEmails(['mail'], 1000, DAY)).toEqual({ ok: true });
    expect(await store.reserveEmails(['mail'], 2000, DAY)).toEqual({ ok: false, nextClaimAt: 1000 + DAY });
    expect(await store.lastEmailClaim(['mail'], 2000, DAY)).toBe(1000);
    expect(await store.reserveEmails(['other'], 2000, DAY)).toEqual({ ok: true });
    await store.releaseEmails(['mail'], 1000);
    expect(await store.lastEmailClaim(['mail'], 2000, DAY)).toBeNull();
    expect(await store.reserveEmails(['mail'], 2000, DAY)).toEqual({ ok: true });
    // After the window it can claim again.
    expect(await store.lastEmailClaim(['mail'], 2000 + DAY, DAY)).toBeNull();
    expect(await store.reserveEmails(['mail'], 2000 + DAY, DAY)).toEqual({ ok: true });
  });

  it("holds all of an account's emails or none of them", async () => {
    const { db, raw } = createTestDb();
    const store = createD1Store(db);
    const held = () => raw.prepare('SELECT fingerprint, claimed_at FROM email_claims ORDER BY fingerprint').all();
    // A row from more than 24 hours ago that the cron hasn't deleted yet.
    await store.reserveEmails(['c'], 1000, DAY);
    const now = 1000 + DAY;
    await store.reserveEmails(['b'], now, DAY);
    // One of three is taken, wherever it stands in the list: nothing is written.
    for (const emails of [['a', 'b', 'c'], ['b', 'a', 'c'], ['c', 'a', 'b']]) {
      expect(await store.reserveEmails(emails, now + 10, DAY)).toEqual({ ok: false, nextClaimAt: now + DAY });
    }
    expect(held()).toEqual([
      { fingerprint: 'b', claimed_at: now },
      { fingerprint: 'c', claimed_at: 1000 },
    ]);
    // With none taken, all three go in, the stale row included.
    await store.releaseEmails(['b'], now);
    expect(await store.reserveEmails(['a', 'b', 'c'], now + 20, DAY)).toEqual({ ok: true });
    expect(held()).toEqual(['a', 'b', 'c'].map(fingerprint => ({ fingerprint, claimed_at: now + 20 })));
    // Each one alone now stops a claim, and the latest one says when.
    expect(await store.lastEmailClaim(['z', 'c'], now + 30, DAY)).toBe(now + 20);
    await store.releaseEmails(['a', 'b', 'c'], now + 20);
    expect(held()).toEqual([]);
    expect(await store.reserveEmails([], now + 30, DAY)).toEqual({ ok: true });
  });

  it('gives back only the claim it took, not a newer one', async () => {
    const store = createD1Store(createTestDb().db);
    await store.reserveEmails(['mail'], 5000, DAY);
    await store.releaseEmails(['mail'], 1000);
    expect(await store.lastEmailClaim(['mail'], 6000, DAY)).toBe(5000);
  });

  it('keeps only a fingerprint and a time for ENS signing wallets', () => {
    const { raw } = createTestDb();
    const columns = raw.prepare('PRAGMA table_info(signer_claims)').all().map(c => c.name);
    expect(columns).toEqual(['fingerprint', 'claimed_at']);
  });

  it('allows one claim per ENS signing wallet per 24 hours, and gives a failed one back', async () => {
    const store = createD1Store(createTestDb().db);
    expect(await store.reserveSigner('wallet', 1000, DAY)).toEqual({ ok: true });
    expect(await store.reserveSigner('wallet', 2000, DAY)).toEqual({ ok: false, nextClaimAt: 1000 + DAY });
    expect(await store.lastSignerClaim('wallet', 2000, DAY)).toBe(1000);
    expect(await store.reserveSigner('other', 2000, DAY)).toEqual({ ok: true });
    // Emails are a table of their own.
    expect(await store.lastEmailClaim(['wallet'], 2000, DAY)).toBeNull();
    await store.releaseSigner('wallet', 1000);
    expect(await store.reserveSigner('wallet', 3000, DAY)).toEqual({ ok: true });
    expect(await store.lastSignerClaim('wallet', 3000 + DAY, DAY)).toBeNull();
    expect(await store.reserveSigner('wallet', 3000 + DAY, DAY)).toEqual({ ok: true });
  });

  it("doesn't count email or signer rows against the daily cap", async () => {
    const store = createD1Store(createTestDb().db);
    await store.reserveEmails(['mail-1', 'mail-2'], 1000, DAY);
    await store.reserveSigner('wallet', 1000, DAY);
    expect(await store.claimsInWindow(1000, DAY)).toBe(0);
    expect(await store.reserve('account', 1000, DAY, 1)).toEqual({ ok: true });
  });

  it('purges email and signer rows older than 24 hours', async () => {
    const { db, raw } = createTestDb();
    const store = createD1Store(db);
    await store.reserveEmails(['old'], 1000, DAY);
    await store.reserveEmails(['new'], 5000, DAY);
    await store.reserveSigner('old', 1000, DAY);
    await store.reserveSigner('new', 5000, DAY);
    await store.purge(1000 + DAY, DAY);
    expect(raw.prepare('SELECT fingerprint FROM email_claims').all()).toEqual([{ fingerprint: 'new' }]);
    expect(raw.prepare('SELECT fingerprint FROM signer_claims').all()).toEqual([{ fingerprint: 'new' }]);
  });

  it('purges rows older than 24 hours', async () => {
    const { db, raw } = createTestDb();
    const store = createD1Store(db);
    await store.reserve('old', 1000, DAY, 10);
    await store.reserve('new', 5000, DAY, 10);
    expect(await store.purge(1000 + DAY, DAY)).toBe(1);
    expect(raw.prepare('SELECT fingerprint FROM claims').all()).toEqual([{ fingerprint: 'new' }]);
  });

  it('counts up to a daily limit, atomically per bucket and day', async () => {
    const store = createD1Store(createTestDb().db);
    expect(await store.take('x_lookups', 100, 2)).toBe(true);
    expect(await store.take('x_lookups', 100, 2)).toBe(true);
    expect(await store.take('x_lookups', 100, 2)).toBe(false);
    expect(await store.count('x_lookups', 100)).toBe(2);
    // Other buckets and the next day start fresh.
    expect(await store.take('ens_checks', 100, 2)).toBe(true);
    expect(await store.take('x_lookups', 101, 2)).toBe(true);
    // A limit of 0 lets nothing through.
    expect(await store.take('ens_claims', 100, 0)).toBe(false);
    expect(await store.count('ens_claims', 100)).toBe(0);
  });

  it('gives a count back, never below zero', async () => {
    const store = createD1Store(createTestDb().db);
    await store.take('ens_claims', 100, 1);
    expect(await store.take('ens_claims', 100, 1)).toBe(false);
    await store.giveBack('ens_claims', 100);
    expect(await store.take('ens_claims', 100, 1)).toBe(true);
    await store.giveBack('ens_claims', 100);
    await store.giveBack('ens_claims', 100);
    expect(await store.count('ens_claims', 100)).toBe(0);
  });

  it('purges daily counts from before yesterday', async () => {
    const { db, raw } = createTestDb();
    const store = createD1Store(db);
    const now = 200 * DAY + 5;
    await store.take('x_lookups', utcDay(now) - 2, 10);
    await store.take('x_lookups', utcDay(now) - 1, 10);
    await store.take('x_lookups', utcDay(now), 10);
    await store.purge(now, DAY);
    expect(raw.prepare('SELECT day FROM daily_counts ORDER BY day').all()).toEqual([{ day: 199 }, { day: 200 }]);
  });

  it('purges hourly payout totals older than 31 days', async () => {
    const { db, raw } = createTestDb();
    const store = createD1Store(db);
    const now = 200 * DAY + 5;
    const hour = utcHour(now);
    await store.recordPayout((hour - PAYOUT_HISTORY_HOURS - 1) * 3600, 1);
    await store.recordPayout((hour - PAYOUT_HISTORY_HOURS) * 3600, 1);
    await store.recordPayout(now, 1);
    await store.purge(now, DAY);
    expect(raw.prepare('SELECT hour FROM hourly_payouts ORDER BY hour').all()).toEqual([
      { hour: hour - PAYOUT_HISTORY_HOURS },
      { hour },
    ]);
  });

  it('purges visitor counts from before today', async () => {
    const { db, raw } = createTestDb();
    const store = createD1Store(db);
    const now = 200 * DAY + 5;
    await store.takeForVisitor('a', 'x_lookups', utcDay(now) - 1, 10);
    await store.takeForVisitor('a', 'x_lookups', utcDay(now), 10);
    await store.purge(now, DAY);
    expect(raw.prepare('SELECT day FROM visitor_counts').all()).toEqual([{ day: 200 }]);
  });

  it('sets a daily mark once, and takes it back', async () => {
    const store = createD1Store(createTestDb().db);
    expect(await store.takeMark('m', 200)).toBe(true);
    expect(await store.takeMark('m', 200)).toBe(false);
    expect(await store.takeMark('n', 200)).toBe(true);
    await store.giveBackMark('m');
    expect(await store.takeMark('m', 200)).toBe(true);
  });

  it('purges daily marks from before today', async () => {
    const { db, raw } = createTestDb();
    const store = createD1Store(db);
    const now = 200 * DAY + 5;
    await store.takeMark('old', utcDay(now) - 1);
    await store.takeMark('new', utcDay(now));
    await store.purge(now, DAY);
    expect(raw.prepare('SELECT mark FROM daily_marks').all()).toEqual([{ mark: 'new' }]);
  });
});
