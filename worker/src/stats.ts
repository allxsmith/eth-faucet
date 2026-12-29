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
  /**
   * Every claim paid since the faucet opened, and the ETH they got. Test
   * sends are left out. Null if the totals couldn't be read.
   */
  allTime: { claims: number; paidEth: number } | null;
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
  recentPayouts(address: Address, limit: number): Promise<RecentPayout[]>;
}

/**
 * Etherscan's API (V2, one address for every chain). It only takes the key in
 * the query string, so this URL is fixed: the key can't be sent anywhere else.
 */
export const ETHERSCAN_API_URL = 'https://api.etherscan.io/v2/api';
export const RECENT_PAYOUTS = 20;
export const CHART_DAYS = 30;
/**
 * Transactions asked for per read. Far more than RECENT_PAYOUTS, because the
 * list also holds ETH sent to the faucet, which is skipped: a run of small
 * top-ups mustn't push the payouts out. Still small enough to parse cheaply.
 */
export const PAYOUTS_PAGE = 500;
const TIMEOUT_MS = 5000;
const TX_HASH = /^0x[0-9a-fA-F]{64}$/;
const WEI = /^\d{1,40}$/;
const UNIX_SECONDS = /^\d{1,11}$/;

/** Why the payouts couldn't be read, as the fixed word that is logged. */
export type PayoutsFailure =
  /** ETHERSCAN_API_KEY isn't set, so nothing was asked. */
  | 'stats_payouts_no_key'
  /** Etherscan doesn't accept the key, or the plan doesn't cover the call. */
  | 'stats_payouts_refused'
  /** Too many calls a second. */
  | 'stats_payouts_rate_limited'
  /** The day's free calls are used up. */
  | 'stats_payouts_daily_limit'
  /** No answer within TIMEOUT_MS. */
  | 'stats_payouts_timeout'
  /** It answered, but not in the shape Etherscan documents. */
  | 'stats_payouts_bad_body'
  /** A full page of transactions without one payout: all of them were sent to the faucet. */
  | 'stats_payouts_crowded'
  /** Anything else: a server error, a redirect or a dropped connection. */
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

/**
 * The fixed word for an Etherscan error. It answers HTTP 200 with the reason
 * as a sentence, which is matched here and then dropped.
 */
function refusal(reason: string): PayoutsFailure {
  if (/invalid api ?key|not supported for this chain|upgrade your api plan/i.test(reason)) return 'stats_payouts_refused';
  if (/daily|resets/i.test(reason)) return 'stats_payouts_daily_limit';
  return /limit/i.test(reason) ? 'stats_payouts_rate_limited' : 'stats_payouts_failed';
}

const PASSING_FAILURES: ReadonlySet<string> = new Set<PayoutsFailure>([
  'stats_payouts_rate_limited',
  'stats_payouts_timeout',
  'stats_payouts_failed',
]);

/** Whether a failed read is likely to work again in a moment, unlike a missing key or a used-up day. */
export function isPassingFailure(event: string): boolean {
  return PASSING_FAILURES.has(event);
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
  return typeof value === 'string' && isAddress(value, { strict: false }) ? getAddress(value) : null;
}

/**
 * Turns Etherscan's list of an address's transactions (`action=txlist`) into
 * payouts. The list also holds ETH sent to the address, and only mined
 * transactions. Anything that isn't a plain ETH send from `from` with a
 * well-formed hash, recipient, value and time is skipped, and failed sends are
 * left out.
 */
export function parseEtherscanPayouts(body: unknown, from: Address, limit = RECENT_PAYOUTS): RecentPayout[] {
  const { status, result } = (body && typeof body === 'object' ? body : {}) as { status?: unknown; result?: unknown };
  // Errors come as { status: '0', result: '<why>' }; no transactions yet as { status: '0', result: [] }.
  if (status === '0' && typeof result === 'string') throw new PayoutsError(refusal(result));
  if (!Array.isArray(result)) throw new PayoutsError('stats_payouts_bad_body');
  const payouts: RecentPayout[] = [];
  for (const item of result) {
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
    if (tx.isError !== '0' || tx.txreceipt_status === '0') continue;
    if (typeof tx.timeStamp !== 'string' || !UNIX_SECONDS.test(tx.timeStamp)) continue;
    payouts.push({
      hash: tx.hash.toLowerCase() as Hex,
      to,
      amountEth: Number(formatEther(wei)),
      timestamp: Number(tx.timeStamp),
      status: 'confirmed',
    });
  }
  // More payouts may sit further back, so "none yet" would be wrong.
  if (payouts.length === 0 && result.length >= PAYOUTS_PAGE) throw new PayoutsError('stats_payouts_crowded');
  return payouts;
}

/** The real reader: Sepolia RPC for the balance, Etherscan for the payouts. */
export function createChainReader(env: Env, fetcher: typeof fetch = (...args) => fetch(...args)): ChainReader {
  let address: Address | null | undefined;
  const client = createPublicClient({
    chain: sepolia,
    transport: http(env.SEPOLIA_RPC_URL, { timeout: TIMEOUT_MS, retryCount: 1 }),
  });
  const apiKey = env.ETHERSCAN_API_KEY?.trim();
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
    async recentPayouts(target, limit) {
      if (!apiKey) throw new PayoutsError('stats_payouts_no_key');
      const query = new URLSearchParams({
        chainid: String(sepolia.id),
        module: 'account',
        action: 'txlist',
        address: target,
        page: '1',
        offset: String(PAYOUTS_PAGE),
        sort: 'desc',
        apikey: apiKey,
      });
      // This URL holds the key: never log it, return it or put it in an error.
      const response = await fetcher(`${ETHERSCAN_API_URL}?${query}`, {
        headers: { Accept: 'application/json' },
        // A redirect could carry the key to another host, so it counts as a failure.
        redirect: 'manual',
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
      return parseEtherscanPayouts(body, target, limit);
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
 * last one saved in D1. The payouts come from Etherscan. Either is
 * null when it can't be had, so a slow RPC or explorer never hides the rest.
 * Failures are logged as fixed words only.
 */
export async function buildStats(
  store: ClaimStore,
  chain: ChainReader | undefined,
  limits: StatsLimits,
  now: number,
  log: (event: 'stats_balance_failed' | 'stats_totals_failed' | PayoutsFailure) => void
): Promise<StatsBody> {
  const { dropEth, dailyCapEth, maxClaims, ensMaxClaims, windowSeconds } = limits;
  const address = chain?.faucetAddress() ?? null;

  const [claims, ensUsed, rows, totals, balance, recent] = await Promise.all([
    store.claimsInWindow(now, windowSeconds),
    ensMaxClaims === null ? Promise.resolve(0) : store.count('ens_claims', utcDay(now)),
    store.payoutsSince(utcHour(now) - PAYOUT_HISTORY_HOURS),
    store.payoutTotals().catch(() => {
      log('stats_totals_failed');
      return null;
    }),
    chain && address ? readBalance(store, chain, address, now, log) : null,
    chain && address
      ? chain.recentPayouts(address, RECENT_PAYOUTS).catch(error => {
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
    allTime: totals && { claims: totals.payouts, paidEth: eth(totals.eth) },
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
