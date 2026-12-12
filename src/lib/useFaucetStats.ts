import { useCallback, useEffect, useRef, useState } from 'react';
import type { FaucetClient, FaucetStats } from '../api/faucet';

/** Where the page's live numbers stand. */
export type StatsState =
  | { status: 'loading' }
  | { status: 'error' }
  | {
      status: 'ready';
      data: FaucetStats;
      /** Demo mode: the numbers are made up, and the sections say so. */
      isDemo: boolean;
      /**
       * Unix seconds when this browser got the numbers. They may have been read
       * on the worker a few minutes before (updatedAt), from its cache.
       */
      readAt?: number;
    };

/** How often the page reads the numbers again. The worker caches them for up to 5 minutes. */
export const STATS_REFRESH_MS = 60_000;

/**
 * Reads the faucet's live numbers when the page opens and every minute after.
 * A failed refresh keeps the last numbers that loaded. `refresh` reads them
 * again now, as after a claim.
 */
export function useFaucetStats(client: FaucetClient, refreshMs = STATS_REFRESH_MS) {
  const [state, setState] = useState<StatsState>({ status: 'loading' });
  const read = useRef<() => Promise<void>>(async () => {});

  useEffect(() => {
    let live = true;
    read.current = () =>
      client.stats().then(
        data => {
          if (!live) return;
          // Two reads can cross (a timer read and a refresh after a claim): keep the newer.
          setState(previous =>
            previous.status === 'ready' && previous.data.updatedAt > data.updatedAt
              ? previous
              : { status: 'ready', data, isDemo: client.isDemo, readAt: Math.floor(Date.now() / 1000) }
          );
        },
        () => {
          if (live) setState(previous => (previous.status === 'ready' ? previous : { status: 'error' }));
        }
      );
    void read.current();
    const timer = refreshMs > 0 ? setInterval(() => void read.current(), refreshMs) : undefined;
    return () => {
      live = false;
      clearInterval(timer);
    };
  }, [client, refreshMs]);

  const refresh = useCallback(() => read.current(), []);
  return { stats: state, refresh };
}
