import { getAddress, isAddress, isAddressEqual, isHex, type Address, type Hex } from 'viem';
import { accountFingerprint, pkceChallenge, randomToken, signToken, verifyToken } from './crypto';
import { ensSignInMessage, secondLevelEthName, type EnsVerifier } from './ens';
import type { Env } from './env';
import { ethToWei, type Payout, type SendResult } from './payout';
import {
  authorizeUrl,
  fetchAccount,
  LookupBudgetSpent,
  isConfigured,
  isOAuthProvider,
  PROVIDERS,
  type OAuthProvider,
  type Provider,
} from './providers';
import { looksLikeRecipient } from './recipient';
import { buildStats, type ChainReader } from './stats';
import { utcDay, type ClaimStore } from './store';

/** One claim per account in any 24 hours. */
export const WINDOW_SECONDS = 24 * 60 * 60;
const OAUTH_COOKIE = '__Host-cwf_oauth';
const ENS_COOKIE = '__Host-cwf_ens';
const SESSION_COOKIE = '__Host-cwf_session';
const OAUTH_TTL_SECONDS = 10 * 60;
const SESSION_TTL_SECONDS = 15 * 60;

/**
 * Events the worker may log. Only these fixed words ever reach the logs:
 * never an account id, fingerprint, wallet address, ENS name or tx hash.
 */
export type LogEvent =
  | 'oauth_state_mismatch'
  | 'provider_failed'
  | 'ens_failed'
  | 'claim_cooldown'
  | 'claim_cap'
  | 'resolve_failed'
  | 'payout_failed'
  | 'payout_unconfirmed'
  | 'rate_limited'
  | 'x_budget'
  | 'ens_budget'
  | 'ens_cap'
  | 'stats_failed'
  | 'stats_budget'
  | 'stats_balance_failed'
  | 'stats_payouts_failed'
  | 'purged';

export interface Deps {
  store: ClaimStore;
  payout: Payout;
  /** Needed only when ENS sign-in is on (MAINNET_RPC_URL set). */
  ens?: EnsVerifier;
  /** Reads the faucet's balance and recent payouts for /api/stats. Unset: both show as unavailable. */
  chain?: ChainReader;
  /** Edge cache for /api/stats (the Workers Cache API). Unset: no caching. */
  cache?: CacheLike;
  now?: () => number;
  fetch?: typeof fetch;
  log?: (event: LogEvent) => void;
}

/** The Cache API methods the stats route uses. */
export interface CacheLike {
  match(request: Request): Promise<Response | undefined>;
  put(request: Request, response: Response): Promise<void>;
  delete(request: Request): Promise<boolean>;
}

/**
 * Seconds the public stats are cached for at the edge, per Cloudflare
 * location. Every miss reads D1, the RPC (Infura budget) and Blockscout, and
 * takes from STATS_DAILY_READS: at 5 minutes one busy location uses 288 reads
 * a day. A payout clears the copy where it was claimed, so the claimer sees it.
 */
export const STATS_MAX_AGE = 300;

function statsCacheKey(env: Env): Request {
  return new Request(`${siteUrl(env)}/api/stats`);
}

interface OAuthState {
  exp: number;
  provider: OAuthProvider;
  state: string;
  verifier: string;
}

/** Lives only in the person's own browser cookie, signed, for 10 minutes. */
interface EnsChallenge {
  exp: number;
  name: string;
  address: Address;
  message: string;
}

interface Session {
  exp: number;
  provider: Provider;
  /** Account fingerprint, never the raw id. */
  fp: string;
}

function json(body: unknown, status = 200, headers: HeadersInit = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...headers },
  });
}

function readCookie(request: Request, name: string): string | undefined {
  const header = request.headers.get('Cookie') ?? '';
  for (const part of header.split(';')) {
    const [key, ...rest] = part.trim().split('=');
    if (key === name) return rest.join('=');
  }
  return undefined;
}

function cookie(name: string, value: string, maxAge: number): string {
  return `${name}=${value}; Path=/; Max-Age=${maxAge}; HttpOnly; Secure; SameSite=Lax`;
}

function siteUrl(env: Env): string {
  return env.SITE_URL.replace(/\/+$/, '');
}

/** Back to the page with a short status the claim card turns into a message. */
function backToSite(env: Env, params: Record<string, string>, cookies: string[] = []): Response {
  const url = new URL(`${siteUrl(env)}/`);
  for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value);
  url.hash = 'claim';
  const headers = new Headers({ Location: url.toString(), 'Cache-Control': 'no-store' });
  for (const value of cookies) headers.append('Set-Cookie', value);
  return new Response(null, { status: 302, headers });
}

function numberSetting(value: string | undefined, fallback: number, allowZero = false): number {
  if (value === undefined || value.trim() === '') return fallback;
  const parsed = Number(value);
  return Number.isFinite(parsed) && (parsed > 0 || (allowZero && parsed === 0)) ? parsed : fallback;
}

/** Defaults for the limits added after the security review (Dec 2026). */
export const DEFAULT_ENS_DAILY_CAP_ETH = 25;
export const DEFAULT_X_DAILY_LOOKUPS = 500;
export const DEFAULT_ENS_DAILY_CHECKS = 3000;
export const DEFAULT_STATS_DAILY_READS = 2000;

export function limits(env: Env) {
  const dropEth = numberSetting(env.DROP_ETH, 1);
  const dailyCapEth = numberSetting(env.DAILY_CAP_ETH, 250);
  const maxClaims = Math.max(1, Math.floor(dailyCapEth / dropEth));
  const ensDailyCapEth = numberSetting(env.ENS_DAILY_CAP_ETH, DEFAULT_ENS_DAILY_CAP_ETH, true);
  return {
    dropEth,
    dailyCapEth,
    maxClaims,
    /** Claims per UTC day with an ENS sign-in, never more than the overall cap. */
    ensMaxClaims: Math.min(maxClaims, Math.floor(ensDailyCapEth / dropEth)),
    xDailyLookups: Math.floor(numberSetting(env.X_DAILY_LOOKUPS, DEFAULT_X_DAILY_LOOKUPS, true)),
    ensDailyChecks: Math.floor(numberSetting(env.ENS_DAILY_CHECKS, DEFAULT_ENS_DAILY_CHECKS, true)),
    statsDailyReads: Math.floor(numberSetting(env.STATS_DAILY_READS, DEFAULT_STATS_DAILY_READS, true)),
  };
}

/**
 * Who the rate limit counts: the IPv4 address, or the /64 network of an IPv6
 * address, since one IPv6 host can use any address in its /64.
 */
export function rateLimitSubject(ip: string): string {
  // IPv4, and IPv4 written in IPv6 form, count per address.
  if (!ip.includes(':') || ip.includes('.')) return ip;
  const [head, tail = ''] = ip.toLowerCase().split('::');
  const left = head ? head.split(':') : [];
  const right = ip.includes('::') && tail ? tail.split(':') : [];
  const groups = ip.includes('::')
    ? [...left, ...Array(Math.max(0, 8 - left.length - right.length)).fill('0'), ...right]
    : left;
  return `${groups.slice(0, 4).map(group => group.replace(/^0+(?=.)/, '')).join(':')}::/64`;
}

/**
 * True when this visitor has made too many sign-in or claim requests in the
 * last minute. The rate limiter gets a keyed hash of the IP, never the IP, and
 * we store nothing. If the limiter itself fails, the daily budgets still hold.
 */
async function overRateLimit(request: Request, env: Env): Promise<boolean> {
  if (!env.AUTH_RATE_LIMITER) return false;
  const ip = rateLimitSubject(request.headers.get('CF-Connecting-IP') ?? 'unknown');
  const key = await accountFingerprint(env.FINGERPRINT_SECRET, 'ip', ip);
  try {
    const { success } = await env.AUTH_RATE_LIMITER.limit({ key });
    return !success;
  } catch {
    return false;
  }
}

export async function handle(request: Request, env: Env, deps: Deps): Promise<Response> {
  const url = new URL(request.url);
  const path = url.pathname;

  if (!path.startsWith('/api/')) {
    return env.ASSETS ? env.ASSETS.fetch(request) : new Response('Not found', { status: 404 });
  }

  const now = Math.floor((deps.now?.() ?? Date.now()) / 1000);
  const log = deps.log ?? ((event: LogEvent) => console.warn(event));

  const auth = path.match(/^\/api\/auth\/([a-z]+)\/(start|callback)$/);
  if (auth && request.method === 'GET') {
    const [, name, step] = auth;
    if (!isOAuthProvider(name) || !isConfigured(name, env)) {
      return json({ error: 'unknown_provider' }, 404);
    }
    if (await overRateLimit(request, env)) {
      log('rate_limited');
      return backToSite(env, { auth: 'busy', provider: name }, [cookie(OAUTH_COOKIE, '', 0)]);
    }
    return step === 'start'
      ? startSignIn(name, env, now)
      : finishSignIn(name, request, url, env, deps, now, log);
  }

  const ens = path.match(/^\/api\/auth\/ens\/(challenge|verify)$/);
  if (ens && request.method === 'POST') {
    if (!isConfigured('ens', env) || !deps.ens) return json({ error: 'unknown_provider' }, 404);
    const refused = refuseCrossSite(request, env);
    if (refused) return refused;
    if (await overRateLimit(request, env)) {
      log('rate_limited');
      return json({ error: 'rate_limited' }, 429);
    }
    return ens[1] === 'challenge'
      ? ensChallenge(request, env, deps, deps.ens, now, log)
      : ensVerify(request, env, deps, deps.ens, now, log);
  }

  if (path === '/api/status' && request.method === 'GET') {
    const session = await verifyToken<Session>(readCookie(request, SESSION_COOKIE), env.SESSION_SECRET, now);
    const { dropEth, dailyCapEth } = limits(env);
    return json({
      providers: PROVIDERS.filter(provider => isConfigured(provider, env)),
      signedIn: session ? { provider: session.provider, expiresAt: session.exp } : null,
      dropEth,
      dailyCapEth,
    });
  }

  if (path === '/api/stats' && request.method === 'GET') {
    return publicStats(env, deps, now, log);
  }

  if (path === '/api/claim' && request.method === 'POST') {
    return claim(request, env, deps, now, log);
  }

  if (path === '/api/sign-out' && request.method === 'POST') {
    return json({ ok: true }, 200, { 'Set-Cookie': cookie(SESSION_COOKIE, '', 0) });
  }

  return json({ error: 'not_found' }, 404);
}

/**
 * The page's live numbers. Public and the same for everyone, so they're
 * cached for STATS_MAX_AGE under one key (any query string is ignored), and
 * a flood of requests costs one D1, RPC and Blockscout read per 5 minutes per
 * Cloudflare location. No cookie is read or set.
 */
async function publicStats(env: Env, deps: Deps, now: number, log: (event: LogEvent) => void): Promise<Response> {
  const key = statsCacheKey(env);
  if (deps.cache) {
    try {
      const hit = await deps.cache.match(key);
      if (hit) return hit;
    } catch {
      // A cache that doesn't answer only costs a fresh read.
    }
  }
  const { dropEth, dailyCapEth, maxClaims, ensMaxClaims, statsDailyReads } = limits(env);
  let body;
  try {
    // Every cache miss reads the RPC and Blockscout, and there's one cache
    // per Cloudflare location, so a daily budget caps what the stats can cost.
    // Only a read that will reach the chain counts against the budget.
    const readChain =
      !deps.chain?.faucetAddress() || (await deps.store.take('stats_reads', utcDay(now), statsDailyReads));
    if (!readChain) log('stats_budget');
    body = await buildStats(
      deps.store,
      deps.chain,
      {
        dropEth,
        dailyCapEth,
        maxClaims,
        ensMaxClaims: isConfigured('ens', env) && deps.ens ? ensMaxClaims : null,
        windowSeconds: WINDOW_SECONDS,
      },
      now,
      log,
      readChain
    );
  } catch {
    log('stats_failed');
    return json({ error: 'stats_unavailable' }, 503);
  }
  const response = json(body, 200, { 'Cache-Control': `public, max-age=${STATS_MAX_AGE}` });
  if (deps.cache) {
    try {
      await deps.cache.put(key, response.clone());
    } catch {
      // Served uncached this time.
    }
  }
  return response;
}

/** POSTs must come from the site itself, as JSON. Cookies are SameSite=Lax as well. */
function refuseCrossSite(request: Request, env: Env): Response | null {
  const origin = request.headers.get('Origin');
  if (origin !== new URL(siteUrl(env)).origin) return json({ error: 'bad_origin' }, 403);
  if (!request.headers.get('Content-Type')?.startsWith('application/json')) {
    return json({ error: 'bad_request' }, 415);
  }
  return null;
}

/** The short-lived claim session. It holds the fingerprint and nothing that names the account. */
async function sessionCookie(provider: Provider, fp: string, env: Env, now: number): Promise<string> {
  const token = await signToken(
    { exp: now + SESSION_TTL_SECONDS, provider, fp } satisfies Session,
    env.SESSION_SECRET
  );
  return cookie(SESSION_COOKIE, token, SESSION_TTL_SECONDS);
}

/**
 * Counts one ENS step that reads mainnet against the day's budget, so a flood
 * of checks can't use up the RPC allowance. False when the budget is spent.
 */
async function takeEnsCheck(deps: Deps, env: Env, now: number, log: (event: LogEvent) => void) {
  if (await deps.store.take('ens_checks', utcDay(now), limits(env).ensDailyChecks)) return true;
  log('ens_budget');
  return false;
}

/**
 * Step 1 of ENS sign-in: check the wallet owns the name now, then hand back a
 * message for it to sign. The address and message ride in a signed cookie in
 * the person's browser; the server keeps nothing.
 */
async function ensChallenge(
  request: Request,
  env: Env,
  deps: Deps,
  ens: EnsVerifier,
  now: number,
  log: (event: LogEvent) => void
): Promise<Response> {
  const body = (await request.json().catch(() => null)) as { name?: unknown; address?: unknown } | null;
  const name = secondLevelEthName(body?.name);
  if (!name) return json({ error: 'not_second_level_eth' }, 400);
  if (typeof body?.address !== 'string' || !isAddress(body.address, { strict: false })) {
    return json({ error: 'bad_address' }, 400);
  }
  const address = getAddress(body.address);

  // Say so before the wallet signs if ENS's share of today's ETH is gone.
  if ((await deps.store.count('ens_claims', utcDay(now))) >= limits(env).ensMaxClaims) {
    return json({ error: 'ens_daily_cap' }, 429);
  }
  if (!(await takeEnsCheck(deps, env, now, log))) return json({ error: 'ens_busy' }, 429);

  let owner: Address | null;
  try {
    owner = await ens.ownerOf(name);
  } catch {
    log('ens_failed');
    return json({ error: 'ens_unavailable' }, 502);
  }
  if (!owner) return json({ error: 'ens_not_registered' }, 400);
  if (!isAddressEqual(owner, address)) return json({ error: 'ens_not_owner' }, 403);

  const exp = now + OAUTH_TTL_SECONDS;
  const message = ensSignInMessage({
    siteUrl: siteUrl(env),
    address,
    name,
    nonce: randomToken(16),
    issuedAt: now,
    expiresAt: exp,
  });
  const token = await signToken({ exp, name, address, message } satisfies EnsChallenge, env.SESSION_SECRET);
  return json({ name, message }, 200, { 'Set-Cookie': cookie(ENS_COOKIE, token, OAUTH_TTL_SECONDS) });
}

/** Step 2: check the signature, check ownership again, then start the claim session. */
async function ensVerify(
  request: Request,
  env: Env,
  deps: Deps,
  ens: EnsVerifier,
  now: number,
  log: (event: LogEvent) => void
): Promise<Response> {
  const clear = cookie(ENS_COOKIE, '', 0);
  const challenge = await verifyToken<EnsChallenge>(readCookie(request, ENS_COOKIE), env.SESSION_SECRET, now);
  if (!challenge) return json({ error: 'ens_challenge_expired' }, 400, { 'Set-Cookie': clear });
  const body = (await request.json().catch(() => null)) as { signature?: unknown } | null;
  const signature = body?.signature;
  if (typeof signature !== 'string' || !isHex(signature)) {
    return json({ error: 'bad_signature' }, 400, { 'Set-Cookie': clear });
  }

  if (!(await takeEnsCheck(deps, env, now, log))) {
    return json({ error: 'ens_busy' }, 429, { 'Set-Cookie': clear });
  }

  let valid: boolean;
  let owner: Address | null;
  try {
    valid = await ens.verifySignature(challenge.address, challenge.message, signature as Hex);
    owner = valid ? await ens.ownerOf(challenge.name) : null;
  } catch {
    log('ens_failed');
    return json({ error: 'ens_unavailable' }, 502, { 'Set-Cookie': clear });
  }
  if (!valid) return json({ error: 'bad_signature' }, 401, { 'Set-Cookie': clear });
  if (!owner || !isAddressEqual(owner, challenge.address)) {
    return json({ error: 'ens_not_owner' }, 403, { 'Set-Cookie': clear });
  }

  // The fingerprint is of the name only. The signing address is not kept.
  const fp = await accountFingerprint(env.FINGERPRINT_SECRET, 'ens', challenge.name);
  const last = await deps.store.lastClaim(fp, now, WINDOW_SECONDS);
  if (last !== null) {
    return json({ error: 'cooldown', nextClaimAt: last + WINDOW_SECONDS }, 429, { 'Set-Cookie': clear });
  }
  const headers = new Headers({ 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
  headers.append('Set-Cookie', clear);
  headers.append('Set-Cookie', await sessionCookie('ens', fp, env, now));
  return new Response(JSON.stringify({ ok: true, provider: 'ens' }), { status: 200, headers });
}

async function startSignIn(provider: OAuthProvider, env: Env, now: number): Promise<Response> {
  const state = randomToken();
  const verifier = randomToken(48);
  const token = await signToken(
    { exp: now + OAUTH_TTL_SECONDS, provider, state, verifier } satisfies OAuthState,
    env.SESSION_SECRET
  );
  const location = authorizeUrl(provider, env, state, await pkceChallenge(verifier));
  return new Response(null, {
    status: 302,
    headers: {
      Location: location,
      'Set-Cookie': cookie(OAUTH_COOKIE, token, OAUTH_TTL_SECONDS),
      'Cache-Control': 'no-store',
    },
  });
}

async function finishSignIn(
  provider: OAuthProvider,
  request: Request,
  url: URL,
  env: Env,
  deps: Deps,
  now: number,
  log: (event: LogEvent) => void
): Promise<Response> {
  const clearOAuth = cookie(OAUTH_COOKIE, '', 0);
  const saved = await verifyToken<OAuthState>(readCookie(request, OAUTH_COOKIE), env.SESSION_SECRET, now);
  const code = url.searchParams.get('code');
  const state = url.searchParams.get('state');
  if (!saved || saved.provider !== provider || !code || !state || state !== saved.state) {
    log('oauth_state_mismatch');
    return backToSite(env, { auth: 'error', provider }, [clearOAuth]);
  }

  // Each X account lookup is billed, and it has to happen before we know the
  // account, so a daily budget caps what X sign-in can cost. It is counted
  // only after a good token exchange, so made-up codes can't use it up.
  const beforeBilledLookup =
    provider === 'x' ? () => deps.store.take('x_lookups', utcDay(now), limits(env).xDailyLookups) : undefined;

  let account;
  try {
    account = await fetchAccount(provider, env, code, saved.verifier, deps.fetch, { beforeBilledLookup });
  } catch (error) {
    if (error instanceof LookupBudgetSpent) {
      log('x_budget');
      return backToSite(env, { auth: 'busy', provider }, [clearOAuth]);
    }
    log('provider_failed');
    return backToSite(env, { auth: 'error', provider }, [clearOAuth]);
  }
  if (!account.paid) return backToSite(env, { auth: 'not-paid', provider }, [clearOAuth]);

  const fp = await accountFingerprint(env.FINGERPRINT_SECRET, provider, account.id);
  const last = await deps.store.lastClaim(fp, now, WINDOW_SECONDS);
  if (last !== null) {
    return backToSite(env, { auth: 'cooldown', provider, next: String(last + WINDOW_SECONDS) }, [clearOAuth]);
  }

  return backToSite(env, { auth: 'ok', provider }, [
    clearOAuth,
    await sessionCookie(provider, fp, env, now),
  ]);
}

async function claim(
  request: Request,
  env: Env,
  deps: Deps,
  now: number,
  log: (event: LogEvent) => void
): Promise<Response> {
  const refused = refuseCrossSite(request, env);
  if (refused) return refused;

  const session = await verifyToken<Session>(readCookie(request, SESSION_COOKIE), env.SESSION_SECRET, now);
  if (!session) return json({ error: 'not_signed_in' }, 401);
  if (await overRateLimit(request, env)) {
    log('rate_limited');
    return json({ error: 'rate_limited' }, 429);
  }
  // A session cookie stays valid until it expires, so check the cooldown
  // before spending an RPC call on resolving the recipient.
  const last = await deps.store.lastClaim(session.fp, now, WINDOW_SECONDS);
  if (last !== null) {
    log('claim_cooldown');
    return json({ error: 'cooldown', nextClaimAt: last + WINDOW_SECONDS }, 429);
  }

  const body = (await request.json().catch(() => null)) as { recipient?: unknown } | null;
  if (!body || !looksLikeRecipient(body.recipient)) return json({ error: 'bad_recipient' }, 400);

  // Resolve before reserving, so an ENS name that doesn't resolve doesn't use up the day.
  let to: `0x${string}` | null;
  try {
    to = await deps.payout.resolve(body.recipient.trim());
  } catch {
    to = null;
  }
  if (!to) {
    log('resolve_failed');
    return json({ error: 'bad_recipient' }, 400);
  }

  const { dropEth, maxClaims, ensMaxClaims } = limits(env);

  // ENS names are cheap to buy in bulk, so ENS claims share a smaller daily
  // cap. Taken first, so an ENS claim never holds an overall slot it can't use.
  const day = utcDay(now);
  const viaEns = session.provider === 'ens';
  if (viaEns && !(await deps.store.take('ens_claims', day, ensMaxClaims))) {
    log('ens_cap');
    return json({ error: 'ens_daily_cap' }, 429);
  }

  const reserved = await deps.store.reserve(session.fp, now, WINDOW_SECONDS, maxClaims);
  if (!reserved.ok) {
    if (viaEns) await deps.store.giveBack('ens_claims', day);
    log(reserved.reason === 'cooldown' ? 'claim_cooldown' : 'claim_cap');
    return reserved.reason === 'cooldown'
      ? json({ error: 'cooldown', nextClaimAt: reserved.nextClaimAt }, 429)
      : json({ error: 'daily_cap' }, 429);
  }

  let result: SendResult;
  try {
    result = await deps.payout.send(to, ethToWei(dropEth));
  } catch {
    // Not expected: send reports failures itself. Without a clear answer the
    // claim is kept, so it can't be paid twice.
    result = { status: 'unknown' };
  }

  // Error messages from the RPC can quote the address, so only fixed words are logged.
  if (result.status === 'not_sent') {
    log('payout_failed');
    await deps.store.release(session.fp, now);
    if (viaEns) await deps.store.giveBack('ens_claims', day);
    return json({ error: 'payout_failed' }, 502);
  }
  const endSession = { 'Set-Cookie': cookie(SESSION_COOKIE, '', 0) };
  if (result.status === 'unknown') {
    log('payout_unconfirmed');
    return json({ error: 'payout_unconfirmed' }, 502, endSession);
  }

  // For the page's charts: one more payout this hour, a count with nothing
  // about who. A failed write mustn't fail a claim that was paid.
  try {
    await deps.store.recordPayout(now, dropEth);
  } catch {
    // The chart misses one payout.
  }
  // So the claimer's next stats read shows their payout (this location only).
  try {
    await deps.cache?.delete(statsCacheKey(env));
  } catch {
    // The stats catch up within STATS_MAX_AGE.
  }

  // The tx hash goes back to this browser only. It is not stored or logged.
  return json({ txHash: result.hash, amountEth: dropEth }, 200, endSession);
}
