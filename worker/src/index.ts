import { handle, WINDOW_SECONDS, type CacheLike } from './app';
import { createViemEnsVerifier } from './ens';
import type { Env } from './env';
import { createViemPayout } from './payout';
import { createChainReader } from './stats';
import { createD1Store } from './store';

export default {
  fetch(request: Request, env: Env, ctx?: { waitUntil(promise: Promise<unknown>): void }): Promise<Response> {
    return handle(request, env, {
      waitUntil: ctx ? promise => ctx.waitUntil(promise) : undefined,
      store: createD1Store(env.DB),
      payout: createViemPayout(env),
      ens: env.MAINNET_RPC_URL ? createViemEnsVerifier(env) : undefined,
      chain: createChainReader(env),
      // Workers' edge cache (caches.default), for the public stats.
      cache: (globalThis as { caches?: { default?: CacheLike } }).caches?.default,
    });
  },

  /** Hourly: delete claim rows older than 24 hours and old daily and hourly counts. */
  async scheduled(_controller: unknown, env: Env): Promise<void> {
    await createD1Store(env.DB).purge(Math.floor(Date.now() / 1000), WINDOW_SECONDS);
  },
};
