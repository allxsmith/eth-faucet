import { getAddress, isAddress, isAddressEqual, isHex, zeroAddress, type Address, type Hex } from 'viem';
import { accountFingerprint, pkceChallenge, randomToken, signToken, verifyToken } from './crypto';
import { ensSignInMessage, secondLevelEthName, type EnsVerifier } from './ens';
import type { Env } from './env';
import { recordFunnel } from './events';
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
import {
  accountTooNew,
  faucetPaused,
  fromBlockedNetwork,
  humanCheck,
  minMainnetBalanceEth,
  turnstileState,
  type TurnstileAction,
} from './guards';
import { looksLikeRecipient } from './recipient';
import { buildStats, isPassingFailure, readBalance, type ChainReader, type PayoutsFailure } from './stats';
import { utcDay, type ClaimStore, type VisitorBucket } from './store';

/** One claim per account in any 24 hours. */
export const WINDOW_SECONDS = 24 * 60 * 60;
const OAUTH_COOKIE = '__Host-cwf_oauth';
const ENS_COOKIE = '__Host-cwf_ens';
const SESSION_COOKIE = '__Host-cwf_session';
/** Set for 24 hours after a claim: this browser has claimed. An extra signal, easy to clear. */
const CLAIMED_COOKIE = '__Host-cwf_claimed';
const OAUTH_TTL_SECONDS = 10 * 60;
/** Left over for gas when deciding whether the faucet can still pay a drop. */
const GAS_MARGIN_ETH = 0.01;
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
  | 'email_cooldown'
  | 'too_many_emails'
  | 'ens_signer_cooldown'
  | 'claim_cap'
  | 'resolve_failed'
  | 'payout_failed'
  | 'payout_unconfirmed'
  | 'rate_limited'
  | 'x_budget'
  | 'ens_budget'
  | 'ens_cap'
  | 'visitor_limit'
  | 'faucet_empty'
  | 'wallet_cooldown'
  | 'ens_replay'
  | 'browser_cooldown'
  | 'give_back_failed'
  | 'network_blocked'
  | 'account_too_new'
  | 'human_check_missing'
  | 'faucet_paused'
  | 'payout_gas_too_high'
  | 'payout_fees_too_high'
  | 'wallet_budget'
  | 'human_check_failed'
  | 'human_check_unavailable'
  | 'wallet_check_failed'
  | 'wallet_no_mainnet_eth'
  | 'stats_failed'
  | 'stats_balance_failed'
  | 'stats_totals_failed'
  | PayoutsFailure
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
  /** The Worker's ctx.waitUntil, so counting runs after the response is sent. Unset: awaited. */
  waitUntil?: (promise: Promise<unknown>) => void;
}

/** The Cache API methods the stats route uses. */
export interface CacheLike {
  match(request: Request): Promise<Response | undefined>;
  put(request: Request, response: Response): Promise<void>;
  delete(request: Request): Promise<boolean>;
}

/**
 * Seconds the public stats are cached for at the edge, per Cloudflare
 * location. A miss reads D1 and Etherscan; the RPC balance read is shared
 * site-wide through D1 (BALANCE_MAX_AGE in stats.ts). A payout clears the
 * copy where it was claimed, so the claimer sees the new totals.
 */
export const STATS_MAX_AGE = 300;
/**
 * The same while the numbers are about to change: Etherscan was slow or busy,
 * or someone claimed in the last STATS_SETTLE_SECONDS and Etherscan may not
 * list that payout yet (it only lists mined ones).
 */
export const STATS_RETRY_AGE = 30;
export const STATS_SETTLE_SECONDS = 120;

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
  /** The message's random nonce, marked used on the first verify. */
  nonce: string;
  name: string;
  address: Address;
  message: string;
}

/** The claimed cookie's payload: only when it runs out. Nothing about the account, wallet or IP. */
interface Claimed {
  exp: number;
  kind: 'claimed';
}

interface Session {
  exp: number;
  provider: Provider;
  /** Account fingerprint, never the raw id. */
  fp: string;
  /**
   * Email fingerprints (keyed hashes of the account's verified emails), never
   * an email. Missing for ENS, and for GitHub or X sign-ins that gave no
   * verified email. A session opened before migration 0008 holds one, as text.
   */
  ef?: string | string[];
  /**
   * ENS only: the fingerprint of the wallet that signed (see
   * signerFingerprint), never the address. Missing in a session opened before
   * migration 0008.
   */
  sf?: string;
}

/** The email fingerprints a session holds, in either shape. */
function sessionEmails(session: Session): string[] {
  return typeof session.ef === 'string' ? [session.ef] : (session.ef ?? []);
}

/**
 * The claim session, if the cookie holds a valid one. Every signed cookie
 * shares SESSION_SECRET, so check the shape too: another cookie's token (an
 * ENS challenge, an OAuth state, the claimed mark) must never pass as a session.
 */
async function readSession(request: Request, env: Env, now: number): Promise<Session | null> {
  const session = await verifyToken<Session>(readCookie(request, SESSION_COOKIE), env.SESSION_SECRET, now);
  if (!session || typeof session.fp !== 'string' || !PROVIDERS.includes(session.provider)) return null;
  const emails: unknown = session.ef === undefined ? [] : sessionEmails(session);
  if (!Array.isArray(emails) || !emails.every(ef => typeof ef === 'string')) return null;
  if (session.sf !== undefined && typeof session.sf !== 'string') return null;
  return session;
}

/** The "already claimed" mark, if this browser holds a valid one. A hint only. */
async function readClaimed(request: Request, env: Env, now: number): Promise<Claimed | null> {
  const claimed = await verifyToken<Claimed>(readCookie(request, CLAIMED_COOKIE), env.SESSION_SECRET, now);
  return claimed?.kind === 'claimed' ? claimed : null;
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

/** ETH per claim when DROP_ETH is not set. */
export const DEFAULT_DROP_ETH = 2.5;
/** Defaults for the limits added after the security review (Dec 2026). */
export const DEFAULT_ENS_DAILY_CAP_ETH = 25;
export const DEFAULT_X_DAILY_LOOKUPS = 500;
export const DEFAULT_ENS_DAILY_CHECKS = 3000;
export const DEFAULT_X_LOOKUPS_PER_VISITOR = 5;
export const DEFAULT_ENS_CHECKS_PER_VISITOR = 40;
/** Mainnet balance checks on receiving wallets per UTC day (its own budget). */
export const DEFAULT_WALLET_DAILY_CHECKS = 3000;
/** One visitor's share of those per UTC day. */
export const DEFAULT_WALLET_CHECKS_PER_VISITOR = 10;

export function limits(env: Env) {
  const dropEth = numberSetting(env.DROP_ETH, DEFAULT_DROP_ETH);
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
    xLookupsPerVisitor: Math.floor(
      numberSetting(env.X_LOOKUPS_PER_VISITOR, DEFAULT_X_LOOKUPS_PER_VISITOR, true)
    ),
    ensChecksPerVisitor: Math.floor(
      numberSetting(env.ENS_CHECKS_PER_VISITOR, DEFAULT_ENS_CHECKS_PER_VISITOR, true)
    ),
    walletDailyChecks: Math.floor(numberSetting(env.WALLET_DAILY_CHECKS, DEFAULT_WALLET_DAILY_CHECKS, true)),
    walletChecksPerVisitor: Math.floor(
      numberSetting(env.WALLET_CHECKS_PER_VISITOR, DEFAULT_WALLET_CHECKS_PER_VISITOR, true)
    ),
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
  const response = await route(request, env, deps);
  // Anonymous funnel counts (sign-in and claim steps only); see events.ts.
  if (new URL(request.url).pathname.startsWith('/api/')) {
    const counted = recordFunnel(request, response, env);
    if (deps.waitUntil) deps.waitUntil(counted);
    else await counted;
  }
  return response;
}

async function route(request: Request, env: Env, deps: Deps): Promise<Response> {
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
    // A browser that claimed in the last 24 hours can't claim again, so don't
    // spend a billed X lookup (or a GitHub round trip) finding that out.
    const claimed = step === 'start' ? await readClaimed(request, env, now) : null;
    if (claimed) {
      log('browser_cooldown');
      return backToSite(env, { auth: 'browser', provider: name, next: String(claimed.exp) });
    }
    // Cloud hosts, VPN providers and Tor can't sign in, so they can't run up
    // X lookups either.
    if (fromBlockedNetwork(request, env)) {
      log('network_blocked');
      return backToSite(env, { auth: 'network', provider: name }, [cookie(OAUTH_COOKIE, '', 0)]);
    }
    // The kill switch: no sign-in at all while the faucet is paused.
    if (faucetPaused(env)) {
      log('faucet_paused');
      return backToSite(env, { auth: 'paused', provider: name }, [cookie(OAUTH_COOKIE, '', 0)]);
    }
    // No sign-in (and no billed X lookup) while the faucet can't pay a drop.
    if (await cantPay(env, deps, now, log)) {
      return backToSite(env, { auth: 'empty', provider: name }, [cookie(OAUTH_COOKIE, '', 0)]);
    }
    // Each X sign-in costs a billed lookup before we know who it is, so it
    // needs a passed human check first. The token arrives in the start URL:
    // it works once, for a few minutes, and says nothing about who.
    if (step === 'start' && name === 'x') {
      const verdict = await humanCheck(url.searchParams.get('human'), env, deps.fetch ?? fetch, 'signin');
      if (verdict !== 'ok') {
        log(
          verdict === 'missing'
            ? 'human_check_missing'
            : verdict === 'failed'
              ? 'human_check_failed'
              : 'human_check_unavailable'
        );
        return backToSite(env, { auth: verdict === 'unavailable' ? 'busy' : 'human', provider: name }, [
          cookie(OAUTH_COOKIE, '', 0),
        ]);
      }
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
    if (faucetPaused(env)) {
      log('faucet_paused');
      return json({ error: 'faucet_paused' }, 503);
    }
    if (ens[1] === 'challenge') {
      const claimed = await readClaimed(request, env, now);
      if (claimed) {
        log('browser_cooldown');
        return json({ error: 'browser_cooldown', nextClaimAt: claimed.exp }, 429);
      }
      if (fromBlockedNetwork(request, env)) {
        log('network_blocked');
        return json({ error: 'network_blocked' }, 403);
      }
      if (await cantPay(env, deps, now, log)) return json({ error: 'faucet_empty' }, 503);
    }
    return ens[1] === 'challenge'
      ? ensChallenge(request, env, deps, deps.ens, now, log)
      : ensVerify(request, env, deps, deps.ens, now, log);
  }

  if (path === '/api/status' && request.method === 'GET') {
    const session = await readSession(request, env, now);
    const { dropEth, dailyCapEth } = limits(env);
    const humanState = turnstileState(env);
    return json({
      providers: PROVIDERS.filter(provider => isConfigured(provider, env)),
      signedIn: session ? { provider: session.provider, expiresAt: session.exp } : null,
      dropEth,
      dailyCapEth,
      // The Turnstile site key is public; the page needs it to show the widget.
      humanCheck: humanState,
      turnstileSiteKey: humanState === 'on' ? env.TURNSTILE_SITE_KEY : null,
      paused: faucetPaused(env),
    });
  }

  if (path === '/api/stats' && request.method === 'GET') {
    return publicStats(request, env, deps, now, log);
  }

  if (path === '/api/claim' && request.method === 'POST') {
    return claim(request, env, deps, now, log);
  }

  if (path === '/api/sign-out' && request.method === 'POST') {
    const refused = refuseCrossSite(request, env);
    if (refused) return refused;
    return json({ ok: true }, 200, { 'Set-Cookie': cookie(SESSION_COOKIE, '', 0) });
  }

  return json({ error: 'not_found' }, 404);
}

/**
 * The page's live numbers. Public and the same for everyone, so they're
 * cached for STATS_MAX_AGE under one key (any query string is ignored). A
 * miss is rate-limited per visitor like sign-in, reads D1 and Etherscan, and
 * shares one RPC balance read per 5 minutes with the whole site. No cookie is
 * read or set.
 */
async function publicStats(
  request: Request,
  env: Env,
  deps: Deps,
  now: number,
  log: (event: LogEvent) => void
): Promise<Response> {
  const key = statsCacheKey(env);
  if (deps.cache) {
    try {
      const hit = await deps.cache.match(key);
      if (hit) return hit;
    } catch {
      // A cache that doesn't answer only costs a fresh read.
    }
  }
  // Only a miss costs reads, so only a miss counts toward the visitor's limit.
  if (await overRateLimit(request, env)) {
    log('rate_limited');
    return json({ error: 'rate_limited' }, 429);
  }
  const { dropEth, dailyCapEth, maxClaims, ensMaxClaims } = limits(env);
  let body;
  let maxAge = STATS_MAX_AGE;
  try {
    if ((await deps.store.claimsInWindow(now, STATS_SETTLE_SECONDS)) > 0) maxAge = STATS_RETRY_AGE;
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
      event => {
        if (isPassingFailure(event)) maxAge = STATS_RETRY_AGE;
        log(event);
      }
    );
  } catch {
    log('stats_failed');
    return json({ error: 'stats_unavailable' }, 503);
  }
  const response = json(body, 200, { 'Cache-Control': `public, max-age=${maxAge}` });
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

/**
 * The short-lived claim session. It holds the fingerprints (the account, and
 * its emails or the wallet that signed for ENS) and nothing that names any of them.
 */
async function sessionCookie(
  provider: Provider,
  fp: string,
  env: Env,
  now: number,
  extra: Pick<Session, 'ef' | 'sf'> = {}
): Promise<string> {
  const session: Session = { exp: now + SESSION_TTL_SECONDS, provider, fp, ...extra };
  const token = await signToken(session, env.SESSION_SECRET);
  return cookie(SESSION_COOKIE, token, SESSION_TTL_SECONDS);
}

/**
 * Who counts as one visitor for the daily shares: an IPv4 address, or an IPv6
 * /48. A /48 is what one home or site is usually given (free tunnels hand out
 * whole /48s), so counting per /64 would let one person be thousands of
 * visitors.
 */
export function dailyVisitorSubject(ip: string): string {
  const subject = rateLimitSubject(ip);
  if (!subject.endsWith('::/64')) return subject;
  return `${subject.slice(0, -'::/64'.length).split(':').slice(0, 3).join(':')}::/48`;
}

/**
 * This visitor's key for today's per-visitor counts: a keyed hash of the IPv4
 * address or IPv6 /48 and the day, so it changes every day. Never the IP.
 */
async function visitorKey(request: Request, env: Env, day: number): Promise<string> {
  const subject = dailyVisitorSubject(request.headers.get('CF-Connecting-IP') ?? 'unknown');
  return accountFingerprint(env.FINGERPRINT_SECRET, 'visitor', `${day}:${subject}`);
}

/**
 * Counts one use of a daily budget (billed X lookups, ENS mainnet checks),
 * first against this visitor's share of it and then against the day's total,
 * so one visitor can't use up the day for everyone. False when either is spent.
 * `keepSpare` leaves that many uses of the visitor's share free, so an ENS
 * challenge only starts when its verify can still run.
 */
async function takeBudget(
  bucket: VisitorBucket,
  request: Request,
  env: Env,
  deps: Deps,
  now: number,
  log: (event: LogEvent) => void,
  keepSpare = 0
): Promise<boolean> {
  const day = utcDay(now);
  const limit = limits(env);
  const [perVisitor, total] =
    bucket === 'x_lookups'
      ? [limit.xLookupsPerVisitor, limit.xDailyLookups]
      : bucket === 'wallet_checks'
        ? [limit.walletChecksPerVisitor, limit.walletDailyChecks]
        : [limit.ensChecksPerVisitor, limit.ensDailyChecks];
  const spent = () => {
    log(bucket === 'x_lookups' ? 'x_budget' : bucket === 'wallet_checks' ? 'wallet_budget' : 'ens_budget');
    return false;
  };
  // When the day's total is already gone, say so without counting the visitor.
  if (total <= 0 || (await deps.store.count(bucket, day)) >= total) return spent();
  const visitor = await visitorKey(request, env, day);
  if (!(await deps.store.takeForVisitor(visitor, bucket, day, perVisitor - keepSpare))) {
    log('visitor_limit');
    return false;
  }
  let taken = false;
  try {
    taken = await deps.store.take(bucket, day, total);
  } finally {
    if (!taken) await deps.store.giveBackForVisitor(visitor, bucket, day);
  }
  return taken || spent();
}

/**
 * The Turnstile check for a JSON route: null when it passed (or isn't asked
 * for), otherwise the refusal to send back.
 */
async function humanRefusal(
  token: unknown,
  action: TurnstileAction,
  env: Env,
  deps: Deps,
  log: (event: LogEvent) => void
): Promise<Response | null> {
  const verdict = await humanCheck(token, env, deps.fetch ?? fetch, action);
  if (verdict === 'ok') return null;
  if (verdict === 'missing') {
    log('human_check_missing');
    return json({ error: 'human_check_not_set_up' }, 503);
  }
  log(verdict === 'failed' ? 'human_check_failed' : 'human_check_unavailable');
  return verdict === 'failed'
    ? json({ error: 'human_check_failed' }, 403)
    : json({ error: 'human_check_unavailable' }, 502);
}

/**
 * True when the faucet's last known balance is under one drop, so a sign-in
 * or claim can't be paid. The balance is read over RPC at most once per
 * BALANCE_MAX_AGE for the whole site (shared with the stats), so a top-up
 * shows within about 5 minutes. Unknown balance: not paused.
 */
async function cantPay(env: Env, deps: Deps, now: number, log: (event: LogEvent) => void): Promise<boolean> {
  const address = deps.chain?.faucetAddress();
  if (!deps.chain || !address) return false;
  const balance = await readBalance(deps.store, deps.chain, address, now, log);
  if (balance === null || balance >= limits(env).dropEth + GAS_MARGIN_ETH) return false;
  log('faucet_empty');
  return true;
}

/**
 * Today's one-use mark for a wallet or an ENS signing request: a keyed hash
 * of the kind, the UTC day and the value, so the same wallet gets a new,
 * unlinkable mark every day. Never the value itself.
 */
function dailyMark(
  env: Env,
  kind: 'wallet' | 'ens-nonce',
  day: number,
  value: string
): Promise<string> {
  return accountFingerprint(env.FINGERPRINT_SECRET, kind, `${day}:${value}`);
}

/**
 * The keyed hash of the wallet that signed in with ENS. It has its own label,
 * and no day in it, so it never equals that wallet's mark for getting ETH.
 */
function signerFingerprint(env: Env, signer: Address): Promise<string> {
  return accountFingerprint(env.FINGERPRINT_SECRET, 'ens-signer', getAddress(signer));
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
  const body = (await request.json().catch(() => null)) as {
    name?: unknown;
    address?: unknown;
    turnstileToken?: unknown;
  } | null;
  const name = secondLevelEthName(body?.name);
  if (!name) return json({ error: 'not_second_level_eth' }, 400);
  if (typeof body?.address !== 'string' || !isAddress(body.address, { strict: false })) {
    return json({ error: 'bad_address' }, 400);
  }
  const address = getAddress(body.address);

  // A human check before any mainnet read, so a script can't spend the day's
  // ENS checks on made-up names.
  const notHuman = await humanRefusal(body.turnstileToken, 'signin', env, deps, log);
  if (notHuman) return notHuman;

  // Say so before the wallet signs if ENS's share of today's ETH is gone.
  if ((await deps.store.count('ens_claims', utcDay(now))) >= limits(env).ensMaxClaims) {
    return json({ error: 'ens_daily_cap' }, 429);
  }
  // Keep one check spare for the verify, so nobody signs a message for nothing.
  if (!(await takeBudget('ens_checks', request, env, deps, now, log, 1))) {
    return json({ error: 'ens_busy' }, 429);
  }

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
  const nonce = randomToken(16);
  const message = ensSignInMessage({
    siteUrl: siteUrl(env),
    address,
    name,
    nonce,
    issuedAt: now,
    expiresAt: exp,
  });
  const token = await signToken({ exp, nonce, name, address, message } satisfies EnsChallenge, env.SESSION_SECRET);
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
  if (!challenge || typeof challenge.nonce !== 'string') {
    return json({ error: 'ens_challenge_expired' }, 400, { 'Set-Cookie': clear });
  }
  const body = (await request.json().catch(() => null)) as { signature?: unknown } | null;
  const signature = body?.signature;
  if (typeof signature !== 'string' || !isHex(signature)) {
    return json({ error: 'bad_signature' }, 400, { 'Set-Cookie': clear });
  }

  // Each signing request works once: a copy of the cookie can't be replayed.
  const nonceDay = utcDay(challenge.exp);
  if (!(await deps.store.takeMark(await dailyMark(env, 'ens-nonce', nonceDay, challenge.nonce), nonceDay))) {
    log('ens_replay');
    return json({ error: 'ens_challenge_expired' }, 400, { 'Set-Cookie': clear });
  }

  if (!(await takeBudget('ens_checks', request, env, deps, now, log))) {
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

  // The account is the name. The signing address isn't kept, only a keyed
  // hash of it, so a wallet with several names gets one claim, not one each.
  const fp = await accountFingerprint(env.FINGERPRINT_SECRET, 'ens', challenge.name);
  const last = await deps.store.lastClaim(fp, now, WINDOW_SECONDS);
  if (last !== null) {
    return json({ error: 'cooldown', nextClaimAt: last + WINDOW_SECONDS }, 429, { 'Set-Cookie': clear });
  }
  // Said only now, after the signature: the challenge step takes anyone's
  // address, so saying it there would tell anyone whether a wallet claimed.
  const sf = await signerFingerprint(env, challenge.address);
  const lastSigner = await deps.store.lastSignerClaim(sf, now, WINDOW_SECONDS);
  if (lastSigner !== null) {
    log('ens_signer_cooldown');
    return json({ error: 'ens_signer_cooldown', nextClaimAt: lastSigner + WINDOW_SECONDS }, 429, {
      'Set-Cookie': clear,
    });
  }
  const headers = new Headers({ 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
  headers.append('Set-Cookie', clear);
  headers.append('Set-Cookie', await sessionCookie('ens', fp, env, now, { sf }));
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

/** The keyed hash of a normalized email, the same from GitHub and X. */
function emailFingerprint(env: Env, email: string): Promise<string> {
  return accountFingerprint(env.FINGERPRINT_SECRET, 'email', email);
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
  // account (X's token doesn't say who it's for), so a per-visitor limit and a
  // daily budget cap what X sign-in can cost. They're counted only after a
  // good token exchange, so made-up codes can't use them up.
  const beforeBilledLookup =
    provider === 'x' ? () => takeBudget('x_lookups', request, env, deps, now, log) : undefined;

  let account;
  try {
    account = await fetchAccount(provider, env, code, saved.verifier, deps.fetch, { beforeBilledLookup });
  } catch (error) {
    // takeBudget has already logged which limit it was.
    if (error instanceof LookupBudgetSpent) return backToSite(env, { auth: 'limit', provider }, [clearOAuth]);
    log('provider_failed');
    return backToSite(env, { auth: 'error', provider }, [clearOAuth]);
  }
  if (!account.paid) return backToSite(env, { auth: 'not-paid', provider }, [clearOAuth]);
  // Fresh accounts made just for the faucet don't count. The date is read in
  // memory and dropped, like the id.
  if (accountTooNew(account.createdAt, env, now)) {
    log('account_too_new');
    return backToSite(env, { auth: 'too-new', provider }, [clearOAuth]);
  }

  // Refused rather than checked in part, or a pile of emails could hide the one that claimed.
  if (!account.emails) {
    log('too_many_emails');
    return backToSite(env, { auth: 'too-many-emails', provider }, [clearOAuth]);
  }

  const fp = await accountFingerprint(env.FINGERPRINT_SECRET, provider, account.id);
  const last = await deps.store.lastClaim(fp, now, WINDOW_SECONDS);
  if (last !== null) {
    return backToSite(env, { auth: 'cooldown', provider, next: String(last + WINDOW_SECONDS) }, [clearOAuth]);
  }

  // GitHub and X accounts that share a verified email count as one claimer.
  // Only keyed hashes of the emails go on, in the signed session; the emails
  // themselves are dropped here with the rest of the account.
  const ef = await Promise.all(account.emails.map(email => emailFingerprint(env, email)));
  if (ef.length > 0) {
    const lastEmail = await deps.store.lastEmailClaim(ef, now, WINDOW_SECONDS);
    if (lastEmail !== null) {
      return backToSite(env, { auth: 'email-cooldown', provider, next: String(lastEmail + WINDOW_SECONDS) }, [
        clearOAuth,
      ]);
    }
  }

  return backToSite(env, { auth: 'ok', provider }, [
    clearOAuth,
    await sessionCookie(provider, fp, env, now, ef.length > 0 ? { ef } : {}),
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
  // The kill switch: nothing is paid while FAUCET_PAUSED is on.
  if (faucetPaused(env)) {
    log('faucet_paused');
    return json({ error: 'faucet_paused' }, 503);
  }

  const session = await readSession(request, env, now);
  if (!session) return json({ error: 'not_signed_in' }, 401);
  if (await overRateLimit(request, env)) {
    log('rate_limited');
    return json({ error: 'rate_limited' }, 429);
  }
  // This browser claimed in the last 24 hours. Only a hint (clearing cookies
  // gets past it); the server-side checks below are what really hold.
  const claimed = await readClaimed(request, env, now);
  if (claimed) {
    log('browser_cooldown');
    return json({ error: 'browser_cooldown', nextClaimAt: claimed.exp }, 429);
  }
  if (fromBlockedNetwork(request, env)) {
    log('network_blocked');
    return json({ error: 'network_blocked' }, 403);
  }

  // A session cookie stays valid until it expires, so check the cooldown
  // before spending an RPC call on resolving the recipient.
  const last = await deps.store.lastClaim(session.fp, now, WINDOW_SECONDS);
  if (last !== null) {
    log('claim_cooldown');
    return json({ error: 'cooldown', nextClaimAt: last + WINDOW_SECONDS }, 429);
  }
  const emails = sessionEmails(session);
  if (emails.length > 0) {
    const lastEmail = await deps.store.lastEmailClaim(emails, now, WINDOW_SECONDS);
    if (lastEmail !== null) {
      log('email_cooldown');
      return json({ error: 'email_cooldown', nextClaimAt: lastEmail + WINDOW_SECONDS }, 429);
    }
  }
  const signer = session.sf;
  if (signer) {
    const lastSigner = await deps.store.lastSignerClaim(signer, now, WINDOW_SECONDS);
    if (lastSigner !== null) {
      log('ens_signer_cooldown');
      return json({ error: 'ens_signer_cooldown', nextClaimAt: lastSigner + WINDOW_SECONDS }, 429);
    }
  }

  // Nothing more (no lookups, no marks) while the faucet can't pay a drop.
  if (await cantPay(env, deps, now, log)) return json({ error: 'faucet_empty' }, 503);

  const body = (await request.json().catch(() => null)) as { recipient?: unknown; turnstileToken?: unknown } | null;
  if (!body || !looksLikeRecipient(body.recipient)) return json({ error: 'bad_recipient' }, 400);
  const recipient = body.recipient.trim();

  // The Turnstile human check, before anything that costs an RPC read.
  const notHuman = await humanRefusal(body.turnstileToken, 'claim', env, deps, log);
  if (notHuman) return notHuman;

  // An ENS name is read on mainnet, so it takes from the same daily budget
  // (and the visitor's share of it) as the ENS sign-in checks.
  if (!isAddress(recipient, { strict: false })) {
    if (!isConfigured('ens', env)) return json({ error: 'bad_recipient' }, 400);
    if (!(await takeBudget('ens_checks', request, env, deps, now, log))) {
      return json({ error: 'name_lookup_busy' }, 429);
    }
  }

  // Resolve before reserving, so an ENS name that doesn't resolve doesn't use up the day.
  let to: `0x${string}` | null;
  try {
    const resolved = await deps.payout.resolve(recipient);
    to = resolved && isAddress(resolved, { strict: false }) ? resolved : null;
  } catch {
    to = null;
  }
  if (!to || isAddressEqual(to, zeroAddress)) {
    log('resolve_failed');
    return json({ error: 'bad_recipient' }, 400);
  }

  // The receiving wallet must already hold a little real ETH on mainnet, so
  // a farm of fresh wallets costs money. One mainnet read, from the same
  // daily budget as the ENS checks. The balance is compared and dropped.
  const minMainnetEth = minMainnetBalanceEth(env);
  if (minMainnetEth > 0) {
    if (!isConfigured('ens', env)) {
      log('wallet_check_failed');
      return json({ error: 'wallet_check_unavailable' }, 503);
    }
    // A budget of its own, so ENS sign-in traffic can't stop every claim.
    if (!(await takeBudget('wallet_checks', request, env, deps, now, log))) {
      return json({ error: 'wallet_check_busy' }, 429);
    }
    let balance: bigint | null;
    try {
      balance = await deps.payout.mainnetBalanceWei(to);
    } catch {
      balance = null;
    }
    if (balance === null) {
      log('wallet_check_failed');
      return json({ error: 'wallet_check_unavailable' }, 502);
    }
    if (balance < ethToWei(minMainnetEth)) {
      log('wallet_no_mainnet_eth');
      return json({ error: 'wallet_needs_mainnet_eth', minMainnetEth }, 403);
    }
  }

  const payTo: Address = to;
  const { dropEth, maxClaims, ensMaxClaims } = limits(env);
  const day = utcDay(now);
  const viaEns = session.provider === 'ens';

  // What this claim has taken so far, to hand back if it doesn't go out.
  const taken: (() => Promise<void>)[] = [];
  // Each undo runs even if an earlier one fails, so one D1 error can't leave
  // a wallet locked out for the rest of the day.
  const giveAllBack = async () => {
    for (const undo of taken.splice(0).reverse()) {
      try {
        await undo();
      } catch {
        log('give_back_failed');
      }
    }
  };

  // Takes the shares and marks in turn. A refusal gives back what was taken;
  // so does a store error, so a failed write can't lock a wallet out all day.
  const takeAll = async (): Promise<Response | null> => {
    // ENS names are cheap to buy in bulk, so ENS claims share a smaller daily
    // cap. Taken first, so an ENS claim never holds an overall slot it can't use.
    if (viaEns) {
      if (!(await deps.store.take('ens_claims', day, ensMaxClaims))) {
        log('ens_cap');
        return json({ error: 'ens_daily_cap' }, 429);
      }
      taken.push(() => deps.store.giveBack('ens_claims', day));
    }

    // One payout per wallet each UTC day, whatever account claims. A keyed,
    // day-salted mark with no time and no link to the account, set atomically.
    // There is deliberately no per-IP payout limit: shared IPv4 addresses
    // (carriers, offices, campuses) would lock out everyone behind them.
    const walletMark = await dailyMark(env, 'wallet', day, getAddress(payTo));
    if (!(await deps.store.takeMark(walletMark, day))) {
      await giveAllBack();
      log('wallet_cooldown');
      return json({ error: 'wallet_cooldown' }, 429);
    }
    taken.push(() => deps.store.giveBackMark(walletMark));

    const reserved = await deps.store.reserve(session.fp, now, WINDOW_SECONDS, maxClaims);
    if (!reserved.ok) {
      await giveAllBack();
      log(reserved.reason === 'cooldown' ? 'claim_cooldown' : 'claim_cap');
      return reserved.reason === 'cooldown'
        ? json({ error: 'cooldown', nextClaimAt: reserved.nextClaimAt }, 429)
        : json({ error: 'daily_cap' }, 429);
    }
    taken.push(() => deps.store.release(session.fp, now));

    // One claim a day per verified email too, whichever of GitHub or X it
    // came through. All of the account's emails are held, or none, in one
    // statement after the account, and given back with it.
    if (emails.length > 0) {
      const heldEmails = await deps.store.reserveEmails(emails, now, WINDOW_SECONDS);
      if (!heldEmails.ok) {
        await giveAllBack();
        log('email_cooldown');
        return json({ error: 'email_cooldown', nextClaimAt: heldEmails.nextClaimAt }, 429);
      }
      taken.push(() => deps.store.releaseEmails(emails, now));
    }

    // And one per wallet that signs in with ENS, however many names it owns.
    if (signer) {
      const heldSigner = await deps.store.reserveSigner(signer, now, WINDOW_SECONDS);
      if (!heldSigner.ok) {
        await giveAllBack();
        log('ens_signer_cooldown');
        return json({ error: 'ens_signer_cooldown', nextClaimAt: heldSigner.nextClaimAt }, 429);
      }
      taken.push(() => deps.store.releaseSigner(signer, now));
    }
    return null;
  };
  let refusal: Response | null;
  try {
    refusal = await takeAll();
  } catch (error) {
    await giveAllBack();
    throw error;
  }
  if (refusal) return refusal;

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
    await giveAllBack();
    // Refused before signing because it would cost too much: nothing was spent.
    if (result.reason === 'gas_too_high') {
      log('payout_gas_too_high');
      return json({ error: 'recipient_needs_too_much_gas' }, 400);
    }
    if (result.reason === 'fees_too_high') {
      log('payout_fees_too_high');
      return json({ error: 'network_fees_high' }, 503);
    }
    log('payout_failed');
    return json({ error: 'payout_failed' }, 502);
  }
  // The claim is kept from here on (paid, or maybe paid): end the session
  // and mark this browser for 24 hours.
  const claimedToken = await signToken(
    { exp: now + WINDOW_SECONDS, kind: 'claimed' } satisfies Claimed,
    env.SESSION_SECRET
  );
  const afterClaim = (response: Response) => {
    response.headers.append('Set-Cookie', cookie(SESSION_COOKIE, '', 0));
    response.headers.append('Set-Cookie', cookie(CLAIMED_COOKIE, claimedToken, WINDOW_SECONDS));
    return response;
  };
  if (result.status === 'unknown') {
    log('payout_unconfirmed');
    return afterClaim(json({ error: 'payout_unconfirmed' }, 502));
  }

  // For the page's charts and all-time totals: one more payout this hour, a
  // count with nothing about who. ETH sent to the faucet's own wallet never
  // left it, so it isn't counted. A failed write mustn't fail a claim that
  // was paid.
  try {
    const own = deps.chain?.faucetAddress();
    if (!own || !isAddressEqual(payTo, own)) await deps.store.recordPayout(now, dropEth);
  } catch {
    // The charts and totals miss one payout.
  }
  // So the claimer's next stats read counts their payout (this location only).
  // The recent claims table lists it once it's mined (STATS_RETRY_AGE).
  try {
    await deps.cache?.delete(statsCacheKey(env));
  } catch {
    // The stats catch up within STATS_MAX_AGE.
  }

  // The tx hash goes back to this browser only. It is not stored or logged.
  return afterClaim(json({ txHash: result.hash, amountEth: dropEth }, 200));
}
