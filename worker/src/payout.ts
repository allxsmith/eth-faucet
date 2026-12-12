import {
  BaseError,
  createPublicClient,
  createWalletClient,
  getAddress,
  http,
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

function rpcAnswer(error: unknown): string | null {
  if (!(error instanceof BaseError)) return null;
  const rpc = error.walk(cause => cause instanceof RpcRequestError);
  return rpc instanceof RpcRequestError ? `${rpc.shortMessage} ${rpc.details}` : null;
}

/**
 * True when the node answered and turned the transaction down (insufficient
 * funds, fee too low and so on), so it was not sent. False when there was no
 * clear answer (timeout, HTTP error, dropped connection) or the answer means
 * the node may already have it.
 */
export function nodeRefused(error: unknown): boolean {
  const answer = rpcAnswer(error);
  return answer !== null && !ACCEPTED.test(answer) && !/nonce too low/i.test(answer);
}

function nodeHasIt(error: unknown): boolean {
  const answer = rpcAnswer(error);
  return answer !== null && ACCEPTED.test(answer);
}

/**
 * Signs first, so the transaction hash is known before anything is sent. A
 * failed broadcast is `not_sent` only when the node clearly refused it. With
 * no clear answer it sends the same signed bytes once more (one signed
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

  try {
    await chain.broadcast(signed);
    return { status: 'sent', hash };
  } catch (error) {
    if (nodeHasIt(error)) return { status: 'sent', hash };
    if (nodeRefused(error)) {
      chain.resetNonce();
      return { status: 'not_sent' };
    }
  }

  // No clear answer. Sending the same signed bytes again can't pay twice.
  try {
    await chain.broadcast(signed);
    return { status: 'sent', hash };
  } catch (error) {
    if (nodeHasIt(error)) return { status: 'sent', hash };
  }
  try {
    if (await chain.isKnown(hash)) return { status: 'sent', hash };
  } catch {
    // Still no answer.
  }
  // If it never went out, the next send must not leave a gap in the nonces.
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
