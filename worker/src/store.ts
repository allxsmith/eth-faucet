import type { D1Like } from './env';

export type ReserveResult =
  | { ok: true }
  | { ok: false; reason: 'cooldown'; nextClaimAt: number }
  | { ok: false; reason: 'cap' };

/**
 * Claim records: an account fingerprint and a time, nothing else.
 * All times are Unix seconds.
 */
export interface ClaimStore {
  /** When this fingerprint last claimed, if inside the window. */
  lastClaim(fingerprint: string, now: number, windowSeconds: number): Promise<number | null>;
  /**
   * Records a claim if the fingerprint has none inside the window and fewer
   * than `maxClaims` claims of anyone fall inside it. One statement, so two
   * requests at once can't both pass.
   */
  reserve(
    fingerprint: string,
    now: number,
    windowSeconds: number,
    maxClaims: number
  ): Promise<ReserveResult>;
  /** Takes back a claim whose payout failed, so the person can try again. */
  release(fingerprint: string, claimedAt: number): Promise<void>;
  /**
   * Adds one to today's count in `bucket` if it is still under `limit`. One
   * statement, so requests at the same moment can't push it past the limit.
   * True if counted, false if the day's limit was already reached.
   */
  take(bucket: DailyBucket, day: number, limit: number): Promise<boolean>;
  /** Takes one back from a day's count, for something that didn't happen after all. */
  giveBack(bucket: DailyBucket, day: number): Promise<void>;
  /** A day's count in `bucket` so far. */
  count(bucket: DailyBucket, day: number): Promise<number>;
  /** How many claims fall inside the window, everyone together. */
  claimsInWindow(now: number, windowSeconds: number): Promise<number>;
  /** Adds one payout of `eth` to its hour's totals (table `hourly_payouts`). */
  recordPayout(now: number, eth: number): Promise<void>;
  /** Hourly payout totals from `sinceHour` on, oldest first. */
  payoutsSince(sinceHour: number): Promise<HourlyPayouts[]>;
  /**
   * Deletes claim rows older than the window, daily counts from before
   * yesterday and hourly payout totals older than 31 days. Returns how many
   * claim rows went.
   */
  purge(now: number, windowSeconds: number): Promise<number>;
}

/** One hour's payouts, everyone together. `hour` is Unix seconds / 3600. */
export interface HourlyPayouts {
  hour: number;
  payouts: number;
  eth: number;
}

/** Hourly payout totals are kept this long, for the 30-day chart. */
export const PAYOUT_HISTORY_HOURS = 31 * 24;

/** The UTC hour number for a Unix time in seconds. */
export function utcHour(now: number): number {
  return Math.floor(now / 3600);
}


/**
 * Daily counters (table `daily_counts`). They hold counts only, never anything
 * about a person:
 * - `x_lookups`: billed X account lookups, a cap on what X sign-in can cost.
 * - `ens_checks`: ENS sign-in steps that read mainnet, a cap on RPC use.
 * - `ens_claims`: claims made with an ENS sign-in, ENS's share of the faucet.
 * - `stats_reads`: fresh reads of the balance (RPC) and recent payouts
 *   (Blockscout) for /api/stats, a cap on what the public stats can cost.
 */
export type DailyBucket = 'x_lookups' | 'ens_checks' | 'ens_claims' | 'stats_reads';

/** The UTC day number for a Unix time in seconds. */
export function utcDay(now: number): number {
  return Math.floor(now / 86_400);
}

export function createD1Store(db: D1Like): ClaimStore {
  return {
    async lastClaim(fingerprint, now, windowSeconds) {
      const row = await db
        .prepare('SELECT claimed_at FROM claims WHERE fingerprint = ?1 AND claimed_at > ?2')
        .bind(fingerprint, now - windowSeconds)
        .first<{ claimed_at: number }>();
      return row ? Number(row.claimed_at) : null;
    },

    async reserve(fingerprint, now, windowSeconds, maxClaims) {
      const cutoff = now - windowSeconds;
      const result = await db
        .prepare(
          `INSERT INTO claims (fingerprint, claimed_at)
           SELECT ?1, ?2
           WHERE (SELECT COUNT(*) FROM claims WHERE claimed_at > ?3) < ?4
           ON CONFLICT(fingerprint) DO UPDATE SET claimed_at = excluded.claimed_at
           WHERE claims.claimed_at <= ?3`
        )
        .bind(fingerprint, now, cutoff, maxClaims)
        .run();
      if (result.meta.changes > 0) return { ok: true };
      const last = await this.lastClaim(fingerprint, now, windowSeconds);
      if (last !== null) {
        return { ok: false, reason: 'cooldown', nextClaimAt: last + windowSeconds };
      }
      return { ok: false, reason: 'cap' };
    },

    async release(fingerprint, claimedAt) {
      await db
        .prepare('DELETE FROM claims WHERE fingerprint = ?1 AND claimed_at = ?2')
        .bind(fingerprint, claimedAt)
        .run();
    },

    async take(bucket, day, limit) {
      if (limit <= 0) return false;
      const result = await db
        .prepare(
          `INSERT INTO daily_counts (bucket, day, count)
           SELECT ?1, ?2, 1 WHERE ?3 > 0
           ON CONFLICT(bucket, day) DO UPDATE SET count = daily_counts.count + 1
           WHERE daily_counts.count < ?3`
        )
        .bind(bucket, day, limit)
        .run();
      return result.meta.changes > 0;
    },

    async giveBack(bucket, day) {
      await db
        .prepare('UPDATE daily_counts SET count = count - 1 WHERE bucket = ?1 AND day = ?2 AND count > 0')
        .bind(bucket, day)
        .run();
    },

    async count(bucket, day) {
      const row = await db
        .prepare('SELECT count FROM daily_counts WHERE bucket = ?1 AND day = ?2')
        .bind(bucket, day)
        .first<{ count: number }>();
      return row ? Number(row.count) : 0;
    },

    async claimsInWindow(now, windowSeconds) {
      const row = await db
        .prepare('SELECT COUNT(*) AS n FROM claims WHERE claimed_at > ?1')
        .bind(now - windowSeconds)
        .first<{ n: number }>();
      return row ? Number(row.n) : 0;
    },

    async recordPayout(now, eth) {
      await db
        .prepare(
          `INSERT INTO hourly_payouts (hour, payouts, eth) VALUES (?1, 1, ?2)
           ON CONFLICT(hour) DO UPDATE SET payouts = payouts + 1, eth = eth + excluded.eth`
        )
        .bind(utcHour(now), eth)
        .run();
    },

    async payoutsSince(sinceHour) {
      const { results } = await db
        .prepare('SELECT hour, payouts, eth FROM hourly_payouts WHERE hour >= ?1 ORDER BY hour')
        .bind(sinceHour)
        .all<HourlyPayouts>();
      return results.map(row => ({ hour: Number(row.hour), payouts: Number(row.payouts), eth: Number(row.eth) }));
    },

    async purge(now, windowSeconds) {
      const result = await db
        .prepare('DELETE FROM claims WHERE claimed_at <= ?1')
        .bind(now - windowSeconds)
        .run();
      await db
        .prepare('DELETE FROM daily_counts WHERE day < ?1')
        .bind(utcDay(now) - 1)
        .run();
      await db
        .prepare('DELETE FROM hourly_payouts WHERE hour < ?1')
        .bind(utcHour(now) - PAYOUT_HISTORY_HOURS)
        .run();
      return result.meta.changes;
    },
  };
}
