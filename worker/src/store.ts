import type { D1Like } from './env';

/** Result of holding a claim's emails, or the wallet that signed in with ENS. */
export type HoldResult = { ok: true } | { ok: false; nextClaimAt: number };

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
   * The latest claim of any of these email fingerprints, if inside the window
   * (table `email_claims`: a keyed hash of a verified email and a time,
   * nothing else).
   */
  lastEmailClaim(fingerprints: readonly string[], now: number, windowSeconds: number): Promise<number | null>;
  /**
   * Records a claim for every one of these email fingerprints, or for none of
   * them if any has a claim inside the window. One statement, so two sign-ins
   * that share an email claiming at once can't both pass.
   */
  reserveEmails(fingerprints: readonly string[], now: number, windowSeconds: number): Promise<HoldResult>;
  /** Takes back the emails' claim when its payout failed or was refused later on. */
  releaseEmails(fingerprints: readonly string[], claimedAt: number): Promise<void>;
  /**
   * When the wallet with this fingerprint last claimed through ENS, if inside
   * the window (table `signer_claims`: a keyed hash of the signing wallet and
   * a time, nothing else).
   */
  lastSignerClaim(fingerprint: string, now: number, windowSeconds: number): Promise<number | null>;
  /**
   * Records an ENS claim for the signing wallet if it has none inside the
   * window. One statement, so two names in one wallet claiming at once can't
   * both pass.
   */
  reserveSigner(fingerprint: string, now: number, windowSeconds: number): Promise<HoldResult>;
  /** Takes back a signing wallet's claim whose payout failed or was refused later on. */
  releaseSigner(fingerprint: string, claimedAt: number): Promise<void>;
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
   * Every payout since the faucet opened, everyone together: the sums in
   * `payout_totals` plus the hours in `hourly_payouts` they don't cover yet.
   * Null if the row is missing, since the hours alone would read too low.
   */
  payoutTotals(): Promise<PayoutTotals | null>;
  /**
   * Claims the next read of the faucet's balance if the last one started
   * `maxAgeSeconds` or more ago (table `faucet_balance`). One statement, so
   * only one request in the whole site wins each turn.
   */
  claimBalanceRead(now: number, maxAgeSeconds: number): Promise<boolean>;
  /** Saves the balance that a claimed read found, in wei. */
  saveBalance(wei: bigint): Promise<void>;
  /** The last balance saved, in wei, or null if none yet. */
  lastBalance(): Promise<bigint | null>;
  /**
   * Like `take`, for one visitor (a daily, keyed hash of the IP; see
   * `visitor_counts`). True if counted, false if that visitor's limit is reached.
   */
  takeForVisitor(visitor: string, bucket: VisitorBucket, day: number, limit: number): Promise<boolean>;
  /** Takes one back from a visitor's count. */
  giveBackForVisitor(visitor: string, bucket: VisitorBucket, day: number): Promise<void>;
  /**
   * Sets a one-use mark for `day` (table `daily_marks`): a keyed hash of a
   * wallet or an ENS signing request. One statement, so two
   * requests at once can't both set it. True if it was set now, false if it
   * was already there.
   */
  takeMark(mark: string, day: number): Promise<boolean>;
  /** Takes a mark back, for a claim that didn't happen after all. */
  giveBackMark(mark: string): Promise<void>;
  /**
   * Deletes claim, email claim and signer claim rows older than the window, daily counts from before
   * yesterday, visitor counts and daily marks from before today and hourly
   * payout totals older than 31 days, once those are added to the all-time
   * totals. Returns how many claim rows went.
   */
  purge(now: number, windowSeconds: number): Promise<number>;
}

/** One hour's payouts, everyone together. `hour` is Unix seconds / 3600. */
export interface HourlyPayouts {
  hour: number;
  payouts: number;
  eth: number;
}

/** All payouts so far, everyone together. */
export interface PayoutTotals {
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
 * - `wallet_checks`: mainnet balance reads on receiving wallets at claim time.
 */
export type DailyBucket = 'x_lookups' | 'ens_checks' | 'ens_claims' | 'wallet_checks';

/** The budgets that are also limited per visitor (table `visitor_counts`). */
export type VisitorBucket = 'x_lookups' | 'ens_checks' | 'wallet_checks';

/** The UTC day number for a Unix time in seconds. */
export function utcDay(now: number): number {
  return Math.floor(now / 86_400);
}

/**
 * The 24-hour holds a claim takes next to the account's own. Both tables have
 * the same two columns, a fingerprint and a time, and work the same way.
 */
function holds(db: D1Like, table: 'email_claims' | 'signer_claims') {
  const last = async (fingerprints: readonly string[], now: number, windowSeconds: number) => {
    const row = await db
      .prepare(
        `SELECT MAX(claimed_at) AS claimed_at FROM ${table}
         WHERE claimed_at > ?2 AND fingerprint IN (SELECT value FROM json_each(?1))`
      )
      .bind(JSON.stringify(fingerprints), now - windowSeconds)
      .first<{ claimed_at: number | null }>();
    return row?.claimed_at == null ? null : Number(row.claimed_at);
  };
  return {
    last,
    /** All of them or none, in one statement. */
    async reserve(fingerprints: readonly string[], now: number, windowSeconds: number): Promise<HoldResult> {
      if (fingerprints.length === 0) return { ok: true };
      const result = await db
        .prepare(
          `INSERT INTO ${table} (fingerprint, claimed_at)
           SELECT value, ?2 FROM json_each(?1)
           WHERE NOT EXISTS (
             SELECT 1 FROM ${table}
             WHERE claimed_at > ?3 AND fingerprint IN (SELECT value FROM json_each(?1))
           )
           ON CONFLICT(fingerprint) DO UPDATE SET claimed_at = excluded.claimed_at`
        )
        .bind(JSON.stringify(fingerprints), now, now - windowSeconds)
        .run();
      if (result.meta.changes > 0) return { ok: true };
      const claimedAt = await last(fingerprints, now, windowSeconds);
      // A row that went stale between the two statements can be claimed on a retry.
      return { ok: false, nextClaimAt: (claimedAt ?? now) + windowSeconds };
    },
    async release(fingerprints: readonly string[], claimedAt: number): Promise<void> {
      await db
        .prepare(
          `DELETE FROM ${table} WHERE claimed_at = ?2 AND fingerprint IN (SELECT value FROM json_each(?1))`
        )
        .bind(JSON.stringify(fingerprints), claimedAt)
        .run();
    },
  };
}

export function createD1Store(db: D1Like): ClaimStore {
  const emails = holds(db, 'email_claims');
  const signers = holds(db, 'signer_claims');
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

    lastEmailClaim: emails.last,
    reserveEmails: emails.reserve,
    releaseEmails: emails.release,

    lastSignerClaim: (fingerprint, now, windowSeconds) => signers.last([fingerprint], now, windowSeconds),
    reserveSigner: (fingerprint, now, windowSeconds) => signers.reserve([fingerprint], now, windowSeconds),
    releaseSigner: (fingerprint, claimedAt) => signers.release([fingerprint], claimedAt),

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

    async payoutTotals() {
      // One statement, so the cron can't move an hour across between two reads.
      const row = await db
        .prepare(
          `SELECT t.payouts + COALESCE(SUM(h.payouts), 0) AS payouts, t.eth + COALESCE(SUM(h.eth), 0) AS eth
           FROM payout_totals t LEFT JOIN hourly_payouts h ON h.hour >= t.through_hour
           WHERE t.id = 1
           GROUP BY t.id`
        )
        .first<PayoutTotals>();
      return row && { payouts: Number(row.payouts), eth: Number(row.eth) };
    },

    async claimBalanceRead(now, maxAgeSeconds) {
      const result = await db
        .prepare(
          `INSERT INTO faucet_balance (id, read_at, balance_wei) VALUES (1, ?1, NULL)
           ON CONFLICT(id) DO UPDATE SET read_at = ?1
           WHERE faucet_balance.read_at <= ?1 - ?2`
        )
        .bind(now, maxAgeSeconds)
        .run();
      return result.meta.changes > 0;
    },

    async saveBalance(wei) {
      await db.prepare('UPDATE faucet_balance SET balance_wei = ?1 WHERE id = 1').bind(wei.toString()).run();
    },

    async lastBalance() {
      const row = await db
        .prepare('SELECT balance_wei FROM faucet_balance WHERE id = 1')
        .first<{ balance_wei: string | null }>();
      return row?.balance_wei ? BigInt(row.balance_wei) : null;
    },

    async takeForVisitor(visitor, bucket, day, limit) {
      if (limit <= 0) return false;
      const result = await db
        .prepare(
          `INSERT INTO visitor_counts (visitor, bucket, day, count)
           SELECT ?1, ?2, ?3, 1 WHERE ?4 > 0
           ON CONFLICT(visitor, bucket, day) DO UPDATE SET count = visitor_counts.count + 1
           WHERE visitor_counts.count < ?4`
        )
        .bind(visitor, bucket, day, limit)
        .run();
      return result.meta.changes > 0;
    },

    async giveBackForVisitor(visitor, bucket, day) {
      await db
        .prepare(
          'UPDATE visitor_counts SET count = count - 1 WHERE visitor = ?1 AND bucket = ?2 AND day = ?3 AND count > 0'
        )
        .bind(visitor, bucket, day)
        .run();
    },

    async takeMark(mark, day) {
      const result = await db
        .prepare('INSERT INTO daily_marks (mark, day) VALUES (?1, ?2) ON CONFLICT(mark) DO NOTHING')
        .bind(mark, day)
        .run();
      return result.meta.changes > 0;
    },

    async giveBackMark(mark) {
      await db.prepare('DELETE FROM daily_marks WHERE mark = ?1').bind(mark).run();
    },

    async purge(now, windowSeconds) {
      const result = await db
        .prepare('DELETE FROM claims WHERE claimed_at <= ?1')
        .bind(now - windowSeconds)
        .run();
      await db.prepare('DELETE FROM email_claims WHERE claimed_at <= ?1').bind(now - windowSeconds).run();
      await db.prepare('DELETE FROM signer_claims WHERE claimed_at <= ?1').bind(now - windowSeconds).run();
      await db
        .prepare('DELETE FROM daily_counts WHERE day < ?1')
        .bind(utcDay(now) - 1)
        .run();
      await db.prepare('DELETE FROM visitor_counts WHERE day < ?1').bind(utcDay(now)).run();
      await db.prepare('DELETE FROM daily_marks WHERE day < ?1').bind(utcDay(now)).run();
      // Last, so a failure here never holds up the deletes above. The hours
      // about to go are added to the all-time totals first, in one statement
      // that also moves `through_hour`, so running it again adds nothing. If
      // it fails, the hours stay and the next run tries again.
      const firstKept = utcHour(now) - PAYOUT_HISTORY_HOURS;
      await db
        .prepare(
          `UPDATE payout_totals SET
             payouts = payouts + COALESCE((SELECT SUM(h.payouts) FROM hourly_payouts h
               WHERE h.hour >= payout_totals.through_hour AND h.hour < ?1), 0),
             eth = eth + COALESCE((SELECT SUM(h.eth) FROM hourly_payouts h
               WHERE h.hour >= payout_totals.through_hour AND h.hour < ?1), 0),
             through_hour = ?1
           WHERE id = 1 AND through_hour < ?1`
        )
        .bind(firstKept)
        .run();
      // Only hours the totals now cover, so none is lost if the row is missing.
      await db
        .prepare(
          `DELETE FROM hourly_payouts
           WHERE hour < ?1 AND hour < (SELECT through_hour FROM payout_totals WHERE id = 1)`
        )
        .bind(firstKept)
        .run();
      return result.meta.changes;
    },
  };
}
