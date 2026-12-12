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
  parseGwei,
  RpcRequestError,
  TransactionNotFoundError,
  type Hex,
  type Transport,
} from 'viem';
import { nonceManager, privateKeyToAccount } from 'viem/accounts';
import { mainnet, sepolia } from 'viem/chains';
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
  | { status: 'not_sent'; reason?: PayoutLimit }
  | { status: 'unknown' };

/**
 * Why a payout was refused before it was signed:
 * - `gas_too_high`: the recipient needs more gas than MAX_PAYOUT_GAS (a
 *   contract that does work when it receives ETH).
 * - `fees_too_high`: Sepolia's fees are above MAX_FEE_GWEI right now.
 */
export type PayoutLimit = 'gas_too_high' | 'fees_too_high';

/** Thrown by `sign` when a payout would cost more than the limits allow. */
export class PayoutLimitError extends Error {
  readonly reason: PayoutLimit;
  constructor(reason: PayoutLimit) {
    super(reason);
    this.reason = reason;
  }
}

/** Default gas a payout may use: a plain transfer is 21,000; smart wallets need a bit more. */
export const DEFAULT_MAX_PAYOUT_GAS = 60_000n;
/** Default ceiling on the fee per gas, in gwei. */
export const DEFAULT_MAX_FEE_GWEI = '50';

/** The gas and fee ceilings for one payout, from MAX_PAYOUT_GAS and MAX_FEE_GWEI. */
export function payoutLimits(env: Pick<Env, 'MAX_PAYOUT_GAS' | 'MAX_FEE_GWEI'>): { gas: bigint; maxFeePerGas: bigint } {
  const gas = /^\d+$/.test(env.MAX_PAYOUT_GAS ?? '') ? BigInt(env.MAX_PAYOUT_GAS!) : DEFAULT_MAX_PAYOUT_GAS;
  let maxFeePerGas: bigint;
  try {
    maxFeePerGas = parseGwei(env.MAX_FEE_GWEI && Number(env.MAX_FEE_GWEI) > 0 ? env.MAX_FEE_GWEI : DEFAULT_MAX_FEE_GWEI);
  } catch {
    maxFeePerGas = parseGwei(DEFAULT_MAX_FEE_GWEI);
  }
  return { gas: gas >= 21_000n ? gas : DEFAULT_MAX_PAYOUT_GAS, maxFeePerGas };
}

/**
 * Checks a prepared transaction against the ceilings. Gas is charged on what
 * is used, up to the limit, so a limit no higher than the ceiling bounds what
 * one payout can burn, even if the recipient reverts.
 */
export function checkPayoutCost(
  prepared: { gas?: bigint; maxFeePerGas?: bigint; gasPrice?: bigint },
  limits: { gas: bigint; maxFeePerGas: bigint }
): void {
  const fee = prepared.maxFeePerGas ?? prepared.gasPrice;
  if (prepared.gas === undefined || prepared.gas > limits.gas) throw new PayoutLimitError('gas_too_high');
  if (fee === undefined || fee > limits.maxFeePerGas) throw new PayoutLimitError('fees_too_high');
}

/** How long a recipient's ENS name lookup on mainnet may take. */
const NAME_LOOKUP_TIMEOUT_MS = 5_000;

/** Sends Sepolia ETH. Swapped for a fake in tests. */
export interface Payout {
  /**
   * A checksummed address for an address or ENS name, or null if it doesn't
   * resolve. Names are looked up on Ethereum mainnet, where people's .eth
   * names live (Sepolia has its own, separate ENS that anyone can register in).
   */
  resolve(recipient: string): Promise<`0x${string}` | null>;
  /** Sends `wei` to `to` and says what it knows about the result. */
  send(to: `0x${string}`, wei: bigint): Promise<SendResult>;
  /**
   * The address's balance on Ethereum mainnet, in wei, or null when mainnet
   * isn't set up. Throws when the read fails.
   */
  mainnetBalanceWei(address: `0x${string}`): Promise<bigint | null>;
}

export function ethToWei(eth: string | number): bigint {
  return parseEther(String(eth));
}

/** The steps of a send, split out so the decisions can be tested without an RPC. */
export interface Broadcaster {
  /**
   * Picks the nonce and fees and signs. Nothing leaves the worker yet. Throws
   * PayoutLimitError when the gas or fees are above the ceilings.
   */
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
 * - `refused`: the node looked at the transaction and turned it down
 *   (insufficient funds, fee too low and so on).
 * - `busy`: the RPC provider turned the request away before handling it (a
 *   rate limit).
 * - `lost`: no clear answer (a timeout, an internal error, a 5xx, a dropped
 *   connection). It may have gone out.
 */
export type BroadcastAnswer = 'has_it' | 'nonce_used' | 'refused' | 'busy' | 'lost';

const TX_REFUSED =
  /insufficient funds|underpriced|intrinsic gas|gas too low|fee cap|less than block base fee|invalid sender|invalid chain|exceeds block gas limit|oversized/i;
const RATE_LIMITED = /rate limit|limit exceeded|too many requests|daily request count/i;

export function readBroadcastError(error: unknown): BroadcastAnswer {
  if (!(error instanceof BaseError)) return 'lost';
  const rpc = error.walk(cause => cause instanceof RpcRequestError);
  const http = error.walk(cause => cause instanceof HttpRequestError);
  let answer: string;
  if (rpc instanceof RpcRequestError) {
    if (rpc.code === -32005) return 'busy';
    answer = `${rpc.shortMessage} ${rpc.details}`;
  } else if (http instanceof HttpRequestError) {
    // Some providers send JSON-RPC errors with a 4xx status; the body is in details.
    if (http.status === 429) return 'busy';
    answer = `${http.details}`;
  } else {
    return 'lost';
  }
  if (ACCEPTED.test(answer)) return 'has_it';
  if (/nonce too low/i.test(answer)) return 'nonce_used';
  if (TX_REFUSED.test(answer)) return 'refused';
  if (RATE_LIMITED.test(answer)) return 'busy';
  return 'lost';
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
 * failed first broadcast is `not_sent` only when the answer shows it didn't go
 * out (the broadcast itself is never retried by the transport, so there was no
 * earlier copy). With no clear answer it sends the same signed bytes once more
 * (one signed transaction can only be paid once) and looks the hash up. If that
 * doesn't show it sent, the result is `unknown`: by then a copy may be out.
 */
export async function sendSafely(chain: Broadcaster, to: `0x${string}`, wei: bigint): Promise<SendResult> {
  let signed: Hex;
  try {
    signed = await chain.sign(to, wei);
  } catch (error) {
    chain.resetNonce();
    return error instanceof PayoutLimitError ? { status: 'not_sent', reason: error.reason } : { status: 'not_sent' };
  }
  const hash = keccak256(signed);
  const sent = { status: 'sent', hash } as const;
  const notSent = () => {
    chain.resetNonce();
    return { status: 'not_sent' } as const;
  };
  const unknown = () => {
    // If it never went out, the next send must not leave a gap in the nonces.
    chain.resetNonce();
    return { status: 'unknown' } as const;
  };

  try {
    await chain.broadcast(signed);
    return sent;
  } catch (error) {
    const answer = readBroadcastError(error);
    if (answer === 'has_it') return sent;
    if (answer === 'refused' || answer === 'busy') return notSent();
    if (answer === 'nonce_used') {
      // Another send (from another worker instance) most likely took the nonce.
      const known = await lookUp(chain, hash);
      return known === true ? sent : known === false ? notSent() : unknown();
    }
  }

  // No clear answer. Sending the same signed bytes again can't pay twice.
  try {
    await chain.broadcast(signed);
    return sent;
  } catch (error) {
    if (readBroadcastError(error) === 'has_it') return sent;
  }
  return (await lookUp(chain, hash)) ? sent : unknown();
}

export function createViemPayout(
  env: Env,
  transport: Transport = http(env.SEPOLIA_RPC_URL),
  // Broadcasts are never retried by the transport: sendSafely decides, so it
  // knows whether an earlier copy could be out there.
  broadcastTransport: Transport = http(env.SEPOLIA_RPC_URL, { retryCount: 0 })
): Payout {
  // The nonce manager hands out nonces in order within one worker instance,
  // so claims that arrive together don't reuse a nonce there.
  const account = privateKeyToAccount(env.FAUCET_PRIVATE_KEY as `0x${string}`, { nonceManager });
  const wallet = createWalletClient({ account, chain: sepolia, transport });
  const reader = createPublicClient({ chain: sepolia, transport });
  const broadcaster = createWalletClient({ account, chain: sepolia, transport: broadcastTransport });
  // Mainnet, read only, for ENS names. Without it, names don't resolve.
  // CCIP-Read is off so a name's owner can't make the worker fetch a URL of
  // their choosing, and the timeout and one retry keep a lookup to one bounded
  // read, matching the one ENS check it takes from the day's budget.
  const names = env.MAINNET_RPC_URL
    ? createPublicClient({
        chain: mainnet,
        ccipRead: false,
        transport: http(env.MAINNET_RPC_URL, { timeout: NAME_LOOKUP_TIMEOUT_MS, retryCount: 1 }),
      })
    : null;

  const limits = payoutLimits(env);
  const chain: Broadcaster = {
    async sign(to, wei) {
      // viem estimates the gas and fees; nothing is signed above the ceilings,
      // so a recipient contract that burns gas can't drain the wallet in fees.
      const request = await wallet.prepareTransactionRequest({ to, value: wei });
      checkPayoutCost(request, limits);
      return wallet.signTransaction(request);
    },
    async broadcast(signed) {
      await broadcaster.sendRawTransaction({ serializedTransaction: signed });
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
      if (!names) return null;
      const address = await names.getEnsAddress({ name: normalize(recipient) });
      return address ? getAddress(address) : null;
    },
    send: (to, wei) => sendSafely(chain, to, wei),
    async mainnetBalanceWei(address) {
      return names ? names.getBalance({ address }) : null;
    },
  };
}
