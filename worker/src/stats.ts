import { createPublicClient, formatEther, getAddress, http, isAddress, type Address, type Hex } from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import { sepolia } from 'viem/chains';
import type { Env } from './env';
import { PAYOUT_HISTORY_HOURS, utcDay, utcHour, type ClaimStore } from './store';

/**
 * The public numbers on the page: the faucet wallet's balance, what's left
 * under today's caps, payout totals per hour, and the last payouts as anyone
 * can see them on-chain. Nothing here is about who claimed: D1 gives counts,
 * and the payouts come from the chain, where every send is public anyway.
 */

/** One payout from the faucet wallet, as the chain shows it. */
export interface RecentPayout {
  hash: Hex;
  to: Address;
  amountEth: number;
  /** Unix seconds. */
  timestamp: number;
  status: 'confirmed' | 'pending';
}

export interface DayTotal {
  /** UTC date, YYYY-MM-DD. */
  day: string;
  eth: number;
}

export interface HourCell {
  /** 0 is Monday, 6 is Sunday (UTC). */
  weekday: number;
  /** 0 to 23, UTC. */
  hour: number;
  payouts: number;
}

/** What GET /api/stats answers. */
export interface StatsBody {
  /** Unix seconds when these numbers were read. */
  updatedAt: number;
  /** The faucet wallet's public address, or null if it couldn't be worked out. */
  faucetAddress: Address | null;
  /** The wallet's Sepolia balance, or null if the RPC didn't answer. */
  balanceEth: number | null;
  dropEth: number;
  /** The rolling 24-hour cap for everyone together. */
  last24h: { claims: number; claimedEth: number; capEth: number; leftEth: number };
  /** ENS sign-ins' share of today's ETH (UTC day), or null when ENS sign-in is off. */
  ensToday: { capEth: number; leftEth: number } | null;
  /** ETH sent per UTC day, the last 30 days, oldest first, today last. */
  daily: DayTotal[];
  /** Payouts in the last 30 days by weekday and hour (UTC), all 168 cells. */
  byHour: HourCell[];
  /** The last payouts from the faucet wallet, newest first, or null if they couldn't be read. */
  recent: RecentPayout[] | null;
}

/**
 * The faucet's balance is read over RPC at most this often for the whole
 * site, and shared through D1, so the Infura budget doesn't depend on how many
 * Cloudflare locations or requests miss the edge cache.
 */
export const BALANCE_MAX_AGE = 300;

/** Reads the chain for the stats. Swapped for a fake in tests. */
export interface ChainReader {
  /** The faucet wallet's public address, or null if the key isn't usable. */
  faucetAddress(): Address | null;
  balanceWei(address: Address): Promise<bigint>;
  /** `now` (Unix seconds) stands in for the time of a send that isn't mined yet. */
  recentPayouts(address: Address, limit: number, now: number): Promise<RecentPayout[]>;
}

/** Blockscout's multichain API for Sepolia (chain 11155111). Needs BLOCKSCOUT_API_KEY. */
export const KEYED_BLOCKSCOUT_API_URL = 'https://api.blockscout.com/11155111/api/v2';
/** The Sepolia explorer's own API, used without a key. It can turn scripts away. */
export const KEYLESS_BLOCKSCOUT_API_URL = 'https://eth-sepolia.blockscout.com/api/v2';
export const RECENT_PAYOUTS = 20;
export const CHART_DAYS = 30;
const TIMEOUT_MS = 5000;
const TX_HASH = /^0x[0-9a-fA-F]{64}$/;
const WEI = /^\d{1,40}$/;

/** Why the payouts couldn't be read, as the fixed word that is logged. */
export type PayoutsFailure =
  /** HTTP 401, 402 or 403: no key, a wrong key, or the day's credits are used up. */
  | 'stats_payouts_refused'
  /** HTTP 429: too many calls at once, or the day's credits are used up. */
  | 'stats_payouts_rate_limited'
  /** No answer within TIMEOUT_MS. */
  | 'stats_payouts_timeout'
  /** It answered, but not with a list of transactions. */
  | 'stats_payouts_bad_body'
  /** Anything else: a wrong URL, a server error, a redirect or a dropped connection. */
  | 'stats_payouts_failed';

/** Carries only the fixed word, never the URL, the key or what the explorer said. */
class PayoutsError extends Error {
  readonly event: PayoutsFailure;
  constructor(event: PayoutsFailure) {
    super(event);
    this.event = event;
  }
}

/** The fixed word for an answer that isn't a 2xx. */
function failedStatus(status: number): PayoutsFailure {
  if (status === 401 || status === 402 || status === 403) return 'stats_payouts_refused';
  return status === 429 ? 'stats_payouts_rate_limited' : 'stats_payouts_failed';
}

/** The fixed word for an error from `recentPayouts`. */
export function payoutsFailure(error: unknown): PayoutsFailure {
  if (error instanceof PayoutsError) return error.event;
  // What AbortSignal.timeout() rejects with, while connecting or reading the body.
  if (error && typeof error === 'object' && (error as { name?: unknown }).name === 'TimeoutError') {
    return 'stats_payouts_timeout';
  }
  return 'stats_payouts_failed';
}

function addressOf(value: unknown): Address | null {
  const hash = value && typeof value === 'object' ? (value as { hash?: unknown }).hash : undefined;
  return typeof hash === 'string' && isAddress(hash, { strict: false }) ? getAddress(hash) : null;
}

/**
 * Turns Blockscout's list of an address's transactions
 * (`/addresses/{address}/transactions?filter=from`) into payouts. Anything
 * that isn't a plain ETH send from `from` with a well-formed hash, recipient,
 * value is skipped, and failed sends are left out. A send that isn't mined
 * yet has no time, so it's listed as pending at `now` (Unix seconds).
 */
export function parseBlockscoutPayouts(
  body: unknown,
  from: Address,
  now: number,
  limit = RECENT_PAYOUTS
): RecentPayout[] {
  const items = body && typeof body === 'object' ? (body as { items?: unknown }).items : undefined;
  if (!Array.isArray(items)) throw new PayoutsError('stats_payouts_bad_body');
  const payouts: RecentPayout[] = [];
  for (const item of items) {
    if (payouts.length >= limit) break;
    if (!item || typeof item !== 'object') continue;
    const tx = item as Record<string, unknown>;
    if (typeof tx.hash !== 'string' || !TX_HASH.test(tx.hash)) continue;
    if (addressOf(tx.from) !== getAddress(from)) continue;
    const to = addressOf(tx.to);
    if (!to) continue;
    if (typeof tx.value !== 'string' || !WEI.test(tx.value)) continue;
    const wei = BigInt(tx.value);
    if (wei <= 0n) continue;
    if (tx.status === 'error' || tx.result === 'error') continue;
    const confirmed = tx.status === 'ok' || tx.result === 'success';
    const time = typeof tx.timestamp === 'string' ? Date.parse(tx.timestamp) : Number.NaN;
    if (confirmed && !Number.isFinite(time)) continue;
    payouts.push({
      hash: tx.hash.toLowerCase() as Hex,
      to,
      amountEth: Number(formatEther(wei)),
      timestamp: Number.isFinite(time) ? Math.floor(time / 1000) : now,
      status: confirmed ? 'confirmed' : 'pending',
    });
  }
  return payouts;
}

/** The real reader: Sepolia RPC for the balance, Blockscout for the payouts. */
export function createChainReader(env: Env, fetcher: typeof fetch = (...args) => fetch(...args)): ChainReader {
  let address: Address | null | undefined;
  const client = createPublicClient({
    chain: sepolia,
    transport: http(env.SEPOLIA_RPC_URL, { timeout: TIMEOUT_MS, retryCount: 1 }),
  });
  const apiKey = env.BLOCKSCOUT_API_KEY?.trim();
  const base = (
    env.BLOCKSCOUT_API_URL?.trim() || (apiKey ? KEYED_BLOCKSCOUT_API_URL : KEYLESS_BLOCKSCOUT_API_URL)
  ).replace(/\/+$/, '');
  return {
    faucetAddress() {
      if (address === undefined) {
        // Only the public address is worked out and kept; the key isn't stored anywhere new.
        try {
          address = privateKeyToAccount(env.FAUCET_PRIVATE_KEY as Hex).address;
        } catch {
          address = null;
        }
      }
      return address;
    },
    balanceWei: target => client.getBalance({ address: target }),
    async recentPayouts(target, limit, now) {
      const response = await fetcher(`${base}/addresses/${target}/transactions?filter=from`, {
        // The key goes in a header, never the URL, so it can't end up in a request log.
        headers: { Accept: 'application/json', ...(apiKey ? { Authorization: `Bearer ${apiKey}` } : {}) },
        // A redirect could carry the key to another host, so with a key it counts as a failure.
        redirect: apiKey ? 'manual' : 'follow',
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      if (!response.ok) throw new PayoutsError(failedStatus(response.status));
      let body: unknown;
      try {
        body = await response.json();
      } catch (error) {
        // A body that isn't JSON; a timeout or a dropped connection keeps its own word.
        throw error instanceof SyntaxError ? new PayoutsError('stats_payouts_bad_body') : error;
      }
      return parseBlockscoutPayouts(body, target, now, limit);
    },
  };
}

export interface StatsLimits {
  dropEth: number;
  dailyCapEth: number;
  maxClaims: number;
  /** Claims per UTC day for ENS sign-ins, or null when ENS sign-in is off. */
  ensMaxClaims: number | null;
  windowSeconds: number;
}

/** Rounds away float dust from adding ETH amounts (0.1 + 0.2). */
function eth(value: number): number {
  return Math.round(value * 1e6) / 1e6;
}

function isoDay(day: number): string {
  return new Date(day * 86_400_000).toISOString().slice(0, 10);
}

/** Totals per UTC day and per weekday-hour, from hourly rows. */
export function chartData(rows: { hour: number; payouts: number; eth: number }[], now: number) {
  const today = utcDay(now);
  const firstDay = today - (CHART_DAYS - 1);
  const daily: DayTotal[] = Array.from({ length: CHART_DAYS }, (_, i) => ({ day: isoDay(firstDay + i), eth: 0 }));
  const byHour: HourCell[] = Array.from({ length: 7 * 24 }, (_, i) => ({
    weekday: Math.floor(i / 24),
    hour: i % 24,
    payouts: 0,
  }));
  for (const row of rows) {
    const day = Math.floor(row.hour / 24);
    if (day < firstDay || day > today) continue;
    daily[day - firstDay].eth += row.eth;
    // getUTCDay() is 0 for Sunday; the chart starts on Monday.
    const weekday = (new Date(row.hour * 3_600_000).getUTCDay() + 6) % 7;
    byHour[weekday * 24 + (row.hour % 24)].payouts += row.payouts;
  }
  for (const total of daily) total.eth = eth(total.eth);
  return { daily, byHour };
}

/**
 * Gathers the stats. D1 answers the counts. The balance comes from the RPC
 * once per BALANCE_MAX_AGE for the whole site, and other requests reuse the
 * last one saved in D1. The payouts come from Blockscout. Either is
 * null when it can't be had, so a slow RPC or explorer never hides the rest.
 * Failures are logged as fixed words only.
 */
export async function buildStats(
  store: ClaimStore,
  chain: ChainReader | undefined,
  limits: StatsLimits,
  now: number,
  log: (event: 'stats_balance_failed' | PayoutsFailure) => void
): Promise<StatsBody> {
  const { dropEth, dailyCapEth, maxClaims, ensMaxClaims, windowSeconds } = limits;
  const address = chain?.faucetAddress() ?? null;

  const [claims, ensUsed, rows, balance, recent] = await Promise.all([
    store.claimsInWindow(now, windowSeconds),
    ensMaxClaims === null ? Promise.resolve(0) : store.count('ens_claims', utcDay(now)),
    store.payoutsSince(utcHour(now) - PAYOUT_HISTORY_HOURS),
    chain && address ? readBalance(store, chain, address, now, log) : null,
    chain && address
      ? chain.recentPayouts(address, RECENT_PAYOUTS, now).catch(error => {
          log(payoutsFailure(error));
          return null;
        })
      : null,
  ]);

  const leftClaims = Math.max(0, maxClaims - claims);
  return {
    updatedAt: now,
    faucetAddress: address,
    balanceEth: balance,
    dropEth,
    last24h: {
      claims,
      claimedEth: eth(claims * dropEth),
      capEth: dailyCapEth,
      leftEth: eth(leftClaims * dropEth),
    },
    ensToday:
      ensMaxClaims === null
        ? null
        : {
            capEth: eth(ensMaxClaims * dropEth),
            // Never more than what's left for everyone together.
            leftEth: eth(Math.min(Math.max(0, ensMaxClaims - ensUsed), leftClaims) * dropEth),
          },
    ...chartData(rows, now),
    recent,
  };
}

/**
 * The faucet's balance in ETH: a fresh RPC read if it's this request's turn,
 * else the last one saved. Null when it isn't known. Never throws.
 */
export async function readBalance(
  store: ClaimStore,
  chain: ChainReader,
  address: Address,
  now: number,
  log: (event: 'stats_balance_failed') => void
): Promise<number | null> {
  try {
    if (await store.claimBalanceRead(now, BALANCE_MAX_AGE)) {
      try {
        const wei = await chain.balanceWei(address);
        await store.saveBalance(wei);
        return Number(formatEther(wei));
      } catch {
        log('stats_balance_failed');
        // Fall back to the last balance saved, if any.
      }
    }
    const saved = await store.lastBalance();
    return saved === null ? null : Number(formatEther(saved));
  } catch {
    log('stats_balance_failed');
    return null;
  }
}
