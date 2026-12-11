import { SITE } from '../config';

export interface ClaimResult {
  txHash: string;
  amountEth: number;
}

/**
 * What the page needs from a faucet backend.
 *
 * The real implementation will talk to PoWFaucet's `/api` and `/pow`
 * websocket (see docs/backend.md). Until then the page runs on the demo
 * client below, which sends nothing.
 */
export interface FaucetClient {
  /** True when no ETH is really sent. The claim card says so. */
  readonly isDemo: boolean;
  claim(recipient: string): Promise<ClaimResult>;
}

function fakeTxHash(): string {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return `0x${Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('')}`;
}

/** A stand-in backend that waits a moment and returns a made-up tx hash. */
export function createDemoFaucet(delayMs = 1200): FaucetClient {
  return {
    isDemo: true,
    claim: async () => {
      await new Promise(resolve => setTimeout(resolve, delayMs));
      return { txHash: fakeTxHash(), amountEth: SITE.dropEth };
    },
  };
}

export const faucet: FaucetClient = createDemoFaucet();
