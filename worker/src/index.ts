import { handle, WINDOW_SECONDS } from './app';
import { createViemEnsVerifier } from './ens';
import type { Env } from './env';
import { createViemPayout } from './payout';
import { createD1Store } from './store';

export default {
  fetch(request: Request, env: Env): Promise<Response> {
    return handle(request, env, {
      store: createD1Store(env.DB),
      payout: createViemPayout(env),
      ens: env.MAINNET_RPC_URL ? createViemEnsVerifier(env) : undefined,
    });
  },

  /** Hourly: delete claim rows older than 24 hours. */
  async scheduled(_controller: unknown, env: Env): Promise<void> {
    await createD1Store(env.DB).purge(Math.floor(Date.now() / 1000), WINDOW_SECONDS);
  },
};
