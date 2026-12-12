import {
  BaseError,
  createPublicClient,
  createWalletClient,
  getAddress,
  http,
  HttpRequestError,
  isAddress,
  keccak256,
  parseEther,
  RpcRequestError,
  TransactionNotFoundError,
  type Hex,
  type Transport,
} from 'viem';
import { nonceManager, privateKeyToAccount } from 'viem/accounts';
import { sepolia } from 'viem/chains';
import { normalize } from 'viem/ens';
import type { Env } from './env';

/**
 * What became of a send.
 * - `sent`: the network has the transaction.
 * - `not_sent`: it never left, or the node turned it down, so the claim can be
 *   given back.
 * - `unknown`: it may have gone out (a timeout after broadcasting, say). The
 *   claim must be kept, or the person could be paid twice.
 */
export type SendResult =
  | { status: 'sent'; hash: Hex }
  | { status: 'not_sent' }
  | { status: 'unknown' };

/** Sends Sepolia ETH. Swapped for a fake in tests. */
export interface Payout {
  /** A checksummed address for an address or ENS name, or null if it doesn't resolve. */
  resolve(recipient: string): Promise<`0x${string}` | null>;
  /** Sends `wei` to `to` and says what it knows about the result. */
  send(to: `0x${string}`, wei: bigint): Promise<SendResult>;
}

export function ethToWei(eth: string | number): bigint {
  return parseEther(String(eth));
}

/** The steps of a send, split out so the decisions can be tested without an RPC. */
export interface Broadcaster {
  /** Picks the nonce and fees and signs. Nothing leaves the worker yet. */
  sign(to: `0x${string}`, wei: bigint): Promise<Hex>;
  /** Sends the signed transaction to the node. */
  broadcast(signed: Hex): Promise<void>;
  /** True if the node knows the transaction (pending or mined). */
  isKnown(hash: Hex): Promise<boolean>;
  /** Forgets cached nonces, so the next send asks the node again. */
  resetNonce(): void;
}

const ACCEPTED = /already known|known transaction|already imported/i;

/**
 * What a failed broadcast tells us.
 * - `has_it`: the node already has this transaction.
 * - `nonce_used`: the nonce was used, by this transaction or another one.
 * - `refused`: the node answered and turned it down (insufficient funds, fee
 *   too low, a 4xx from the RPC provider), so it was not sent.
 * - `lost`: no clear answer (a timeout, a 5xx, a dropped connection). It may
 *   have gone out.
 */
export type BroadcastAnswer = 'has_it' | 'nonce_used' | 'refused' | 'lost';

export function readBroadcastError(error: unknown): BroadcastAnswer {
  if (!(error instanceof BaseError)) return 'lost';
  let answer: string | null = null;
  const rpc = error.walk(cause => cause instanceof RpcRequestError);
  if (rpc instanceof RpcRequestError) {
    answer = `${rpc.shortMessage} ${rpc.details}`;
  } else {
    // Some providers send JSON-RPC errors with a 4xx status. A 4xx (other than
    // a request timeout) means the request was turned away, not handled.
    const http = error.walk(cause => cause instanceof HttpRequestError);
    if (http instanceof HttpRequestError && http.status && http.status >= 400 && http.status < 500 && http.status !== 408) {
      answer = `${http.details}`;
    }
  }
  if (answer === null) return 'lost';
  if (ACCEPTED.test(answer)) return 'has_it';
  if (/nonce too low/i.test(answer)) return 'nonce_used';
  return 'refused';
}

async function lookUp(chain: Broadcaster, hash: Hex): Promise<boolean | null> {
  try {
    return await chain.isKnown(hash);
  } catch {
    return null;
  }
}

/**
 * Signs first, so the transaction hash is known before anything is sent. A
 * failed broadcast is `not_sent` only when the node clearly didn't take it.
 * With no clear answer it sends the same signed bytes once more (one signed
 * transaction can only be paid once) and looks the hash up. If that still
 * doesn't settle it, the result is `unknown`.
 */
export async function sendSafely(chain: Broadcaster, to: `0x${string}`, wei: bigint): Promise<SendResult> {
  let signed: Hex;
  try {
    signed = await chain.sign(to, wei);
  } catch {
    chain.resetNonce();
    return { status: 'not_sent' };
  }
  const hash = keccak256(signed);
  const sent = { status: 'sent', hash } as const;
  const notSent = () => {
    chain.resetNonce();
    return { status: 'not_sent' } as const;
  };

  try {
    await chain.broadcast(signed);
    return sent;
  } catch (error) {
    const answer = readBroadcastError(error);
    if (answer === 'has_it') return sent;
    if (answer === 'refused') return notSent();
    if (answer === 'nonce_used') {
      // First time these bytes went out, so another transaction (from another
      // worker instance) took the nonce. Check, in case the RPC retried for us.
      return (await lookUp(chain, hash)) ? sent : notSent();
    }
  }

  // No clear answer. Sending the same signed bytes again can't pay twice.
  let again: BroadcastAnswer;
  try {
    await chain.broadcast(signed);
    return sent;
  } catch (error) {
    again = readBroadcastError(error);
  }
  if (again === 'has_it') return sent;
  const known = await lookUp(chain, hash);
  if (known) return sent;
  // A pending or mined copy would have been "already known" or "nonce too low",
  // so a plain refusal means the first try never reached the node.
  if (again === 'refused' && known === false) return notSent();
  // "nonce too low" here can mean the first try was mined and the lookup is
  // behind, so the claim is kept. Reset in case it never went out.
  chain.resetNonce();
  return { status: 'unknown' };
}

export function createViemPayout(env: Env, transport: Transport = http(env.SEPOLIA_RPC_URL)): Payout {
  // The nonce manager hands out nonces in order within one worker instance,
  // so claims that arrive together don't reuse a nonce there.
  const account = privateKeyToAccount(env.FAUCET_PRIVATE_KEY as `0x${string}`, { nonceManager });
  const wallet = createWalletClient({ account, chain: sepolia, transport });
  const reader = createPublicClient({ chain: sepolia, transport });

  const chain: Broadcaster = {
    async sign(to, wei) {
      const request = await wallet.prepareTransactionRequest({ to, value: wei });
      return wallet.signTransaction(request);
    },
    async broadcast(signed) {
      await wallet.sendRawTransaction({ serializedTransaction: signed });
    },
    async isKnown(hash) {
      try {
        await reader.getTransaction({ hash });
        return true;
      } catch (error) {
        if (error instanceof TransactionNotFoundError) return false;
        throw error;
      }
    },
    resetNonce() {
      nonceManager.reset({ address: account.address, chainId: sepolia.id });
    },
  };

  return {
    async resolve(recipient) {
      if (isAddress(recipient, { strict: false })) return getAddress(recipient);
      const address = await reader.getEnsAddress({ name: normalize(recipient) });
      return address ?? null;
    },
    send: (to, wei) => sendSafely(chain, to, wei),
  };
}
