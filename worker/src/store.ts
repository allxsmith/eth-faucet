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
  /** Deletes rows older than the window. Returns how many went. */
  purge(now: number, windowSeconds: number): Promise<number>;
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

    async purge(now, windowSeconds) {
      const result = await db
        .prepare('DELETE FROM claims WHERE claimed_at <= ?1')
        .bind(now - windowSeconds)
        .run();
      return result.meta.changes;
    },
  };
}
