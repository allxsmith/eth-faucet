/**
 * The "built with bestax" pitch shows as a Modal after a browser's first
 * claim, and as a quieter Notification after later claims. This remembers
 * which one a browser has had.
 */
export const PITCH_STORAGE_KEY = 'eth-faucet:bestax-pitch-seen';

type PitchStorage = Pick<Storage, 'getItem' | 'setItem'>;

function browserStorage(): PitchStorage | undefined {
  try {
    return window.localStorage;
  } catch {
    // Storage can be blocked (private windows, embedded previews).
    return undefined;
  }
}

export function hasSeenPitch(storage = browserStorage()): boolean {
  try {
    return storage?.getItem(PITCH_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

export function markPitchSeen(storage = browserStorage()): void {
  try {
    storage?.setItem(PITCH_STORAGE_KEY, '1');
  } catch {
    // Without storage the modal shows again next visit, which is harmless.
  }
}
