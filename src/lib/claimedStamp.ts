/**
 * A "claimed until" time kept in this browser's localStorage beside the
 * worker's signed cookie, for people who clear cookies but not site data.
 * It holds one number, the Unix second the 24 hours run out, and nothing
 * about the account, wallet or connection. Like the cookie it is only a
 * hint: the worker's own checks decide.
 */
const KEY = 'cwf_claimed_until';

function store(): Storage | null {
  try {
    return typeof window === 'undefined' ? null : window.localStorage;
  } catch {
    // Storage can be switched off; then there is simply no stamp.
    return null;
  }
}

/** When this browser may claim again, in Unix seconds, or null if it may now. */
export function claimedUntil(now = Math.floor(Date.now() / 1000)): number | null {
  const storage = store();
  if (!storage) return null;
  try {
    const until = Number(storage.getItem(KEY));
    if (Number.isInteger(until) && until > now) return until;
    storage.removeItem(KEY);
  } catch {
    // Unreadable: treat as no stamp.
  }
  return null;
}

/** Marks this browser as having claimed until `until` (Unix seconds). */
export function markClaimed(until: number): void {
  try {
    store()?.setItem(KEY, String(Math.floor(until)));
  } catch {
    // Full or blocked storage: the cookie and the worker still hold.
  }
}

/** Removes the stamp (tests and stories). */
export function clearClaimed(): void {
  try {
    store()?.removeItem(KEY);
  } catch {
    // Nothing to do.
  }
}
