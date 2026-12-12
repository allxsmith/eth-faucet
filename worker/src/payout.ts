import { createPublicClient, createWalletClient, getAddress, isAddress, parseEther } from 'viem';
import { nonceManager, privateKeyToAccount } from 'viem/accounts';
import { sepolia } from 'viem/chains';
import { normalize } from 'viem/ens';
import type { Env } from './env';
import { rpcTransport } from './rpc';

/** Sends Sepolia ETH. Swapped for a fake in tests. */
export interface Payout {
  /** A checksummed address for an address or ENS name, or null if it doesn't resolve. */
  resolve(recipient: string): Promise<`0x${string}` | null>;
  /** Sends `wei` to `to` and returns the transaction hash. */
  send(to: `0x${string}`, wei: bigint): Promise<`0x${string}`>;
}

export function ethToWei(eth: string | number): bigint {
  return parseEther(String(eth));
}

export function createViemPayout(env: Env): Payout {
  const transport = rpcTransport(env.SEPOLIA_RPC_URL, env);
  // The nonce manager hands out nonces in order within one worker instance,
  // so claims that arrive together don't reuse a nonce there.
  const account = privateKeyToAccount(env.FAUCET_PRIVATE_KEY as `0x${string}`, { nonceManager });
  const wallet = createWalletClient({ account, chain: sepolia, transport });
  const reader = createPublicClient({ chain: sepolia, transport });

  return {
    async resolve(recipient) {
      if (isAddress(recipient, { strict: false })) return getAddress(recipient);
      const address = await reader.getEnsAddress({ name: normalize(recipient) });
      return address ?? null;
    },
    async send(to, wei) {
      return wallet.sendTransaction({ to, value: wei });
    },
  };
}
