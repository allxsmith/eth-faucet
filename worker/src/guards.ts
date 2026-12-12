import type { Env } from './env';

/**
 * Extra gates on who can sign in and claim: the network a request comes
 * from, how old the account is, and a Cloudflare Turnstile human check.
 * Each reads what it needs in memory and keeps nothing.
 */

/** The part of Cloudflare's request.cf the gates read. Missing outside Workers. */
interface CfInfo {
  asn?: number;
  country?: string;
}

function cfOf(request: Request): CfInfo | undefined {
  return (request as Request & { cf?: CfInfo }).cf;
}

/** The AS numbers in BLOCKED_ASNS. */
export function blockedAsns(env: Env): Set<number> {
  return new Set(
    (env.BLOCKED_ASNS ?? '')
      .split(',')
      .map(value => Number(value.trim()))
      .filter(value => Number.isInteger(value) && value > 0)
  );
}

/**
 * True when the request comes from a network the faucet turns away: a cloud
 * host or VPN in BLOCKED_ASNS, or Tor when BLOCK_TOR is on. Cloudflare marks
 * Tor exit nodes with the country code T1. The network number is read from
 * the request and never stored or logged.
 */
export function fromBlockedNetwork(request: Request, env: Env): boolean {
  const cf = cfOf(request);
  if (!cf) return false;
  if (env.BLOCK_TOR === 'true' && cf.country === 'T1') return true;
  return typeof cf.asn === 'number' && blockedAsns(env).has(cf.asn);
}

/** Days an account must have existed, or 0 when the check is off. */
export function minAccountAgeDays(env: Env): number {
  const days = Number(env.MIN_ACCOUNT_AGE_DAYS ?? '0');
  return Number.isFinite(days) && days > 0 ? days : 0;
}

/**
 * True when the account is younger than MIN_ACCOUNT_AGE_DAYS. An account
 * whose age the provider didn't give counts as too new while the check is on.
 */
export function accountTooNew(createdAt: number | null, env: Env, now: number): boolean {
  const days = minAccountAgeDays(env);
  if (days === 0) return false;
  return createdAt === null || now - createdAt < days * 86_400;
}

/** ETH the receiving wallet must hold on mainnet, or 0 when the check is off. */
export function minMainnetBalanceEth(env: Env): number {
  const eth = Number(env.MIN_MAINNET_BALANCE_ETH ?? '0');
  return Number.isFinite(eth) && eth > 0 ? eth : 0;
}

/**
 * Whether claims need a Turnstile check, and whether it is set up:
 * 'off' (not asked for), 'on' (asked for and set up) or 'missing' (asked
 * for, but a key is unset, so claims are refused until it is).
 */
export function turnstileState(env: Env): 'off' | 'on' | 'missing' {
  if (env.REQUIRE_TURNSTILE !== 'true') return 'off';
  return env.TURNSTILE_SITE_KEY && env.TURNSTILE_SECRET_KEY ? 'on' : 'missing';
}

/** The action name the page's widget sends, checked on the way back. */
export const TURNSTILE_ACTION = 'claim';
const SITEVERIFY_URL = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';
const SITEVERIFY_TIMEOUT_MS = 5_000;

/**
 * Asks Cloudflare whether a Turnstile token is good, for this site and the
 * claim action. Tokens work once and for 5 minutes. The visitor's IP is not
 * sent (siteverify doesn't need it). 'unavailable' when Cloudflare didn't
 * answer, so the page can say "try again" rather than "failed".
 */
export async function verifyTurnstile(
  token: string,
  env: Env,
  fetchImpl: typeof fetch
): Promise<'ok' | 'failed' | 'unavailable'> {
  let response: Response;
  try {
    response = await fetchImpl(SITEVERIFY_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ secret: env.TURNSTILE_SECRET_KEY ?? '', response: token }),
      signal: AbortSignal.timeout(SITEVERIFY_TIMEOUT_MS),
    });
  } catch {
    return 'unavailable';
  }
  if (!response.ok) return 'unavailable';
  const result = (await response.json().catch(() => null)) as {
    success?: boolean;
    action?: string;
    hostname?: string;
  } | null;
  if (!result) return 'unavailable';
  const host = new URL(env.SITE_URL).hostname;
  return result.success === true && result.action === TURNSTILE_ACTION && result.hostname === host
    ? 'ok'
    : 'failed';
}
