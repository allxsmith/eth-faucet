import { getAddress, isAddress, isAddressEqual, isHex, type Address, type Hex } from 'viem';
import { accountFingerprint, pkceChallenge, randomToken, signToken, verifyToken } from './crypto';
import { ensSignInMessage, secondLevelEthName, type EnsVerifier } from './ens';
import type { Env } from './env';
import { ethToWei, type Payout } from './payout';
import {
  authorizeUrl,
  fetchAccount,
  isXLookupRefused,
  isConfigured,
  isOAuthProvider,
  PROVIDERS,
  type OAuthProvider,
  type Provider,
} from './providers';
import { looksLikeRecipient } from './recipient';
import type { ClaimStore } from './store';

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
  | 'x_lookup_refused'
  | 'ens_failed'
  | 'claim_cooldown'
  | 'claim_cap'
  | 'resolve_failed'
  | 'payout_failed'
  | 'purged';

export interface Deps {
  store: ClaimStore;
  payout: Payout;
  /** Needed only when ENS sign-in is on (MAINNET_RPC_URL set). */
  ens?: EnsVerifier;
  now?: () => number;
  fetch?: typeof fetch;
  log?: (event: LogEvent) => void;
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

function numberSetting(value: string | undefined, fallback: number): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

export function limits(env: Env) {
  const dropEth = numberSetting(env.DROP_ETH, 1);
  const dailyCapEth = numberSetting(env.DAILY_CAP_ETH, 250);
  return { dropEth, dailyCapEth, maxClaims: Math.max(1, Math.floor(dailyCapEth / dropEth)) };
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
    return step === 'start'
      ? startSignIn(name, env, now)
      : finishSignIn(name, request, url, env, deps, now, log);
  }

  const ens = path.match(/^\/api\/auth\/ens\/(challenge|verify)$/);
  if (ens && request.method === 'POST') {
    if (!isConfigured('ens', env) || !deps.ens) return json({ error: 'unknown_provider' }, 404);
    const refused = refuseCrossSite(request, env);
    if (refused) return refused;
    return ens[1] === 'challenge'
      ? ensChallenge(request, env, deps.ens, now, log)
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

  if (path === '/api/claim' && request.method === 'POST') {
    return claim(request, env, deps, now, log);
  }

  if (path === '/api/sign-out' && request.method === 'POST') {
    return json({ ok: true }, 200, { 'Set-Cookie': cookie(SESSION_COOKIE, '', 0) });
  }

  return json({ error: 'not_found' }, 404);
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
 * Step 1 of ENS sign-in: check the wallet owns the name now, then hand back a
 * message for it to sign. The address and message ride in a signed cookie in
 * the person's browser; the server keeps nothing.
 */
async function ensChallenge(
  request: Request,
  env: Env,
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

  let account;
  try {
    account = await fetchAccount(provider, env, code, saved.verifier, deps.fetch);
  } catch (error) {
    if (isXLookupRefused(error)) {
      log('x_lookup_refused');
      return backToSite(env, { auth: 'x-refused', provider }, [clearOAuth]);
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

  const { dropEth, maxClaims } = limits(env);
  const reserved = await deps.store.reserve(session.fp, now, WINDOW_SECONDS, maxClaims);
  if (!reserved.ok) {
    log(reserved.reason === 'cooldown' ? 'claim_cooldown' : 'claim_cap');
    return reserved.reason === 'cooldown'
      ? json({ error: 'cooldown', nextClaimAt: reserved.nextClaimAt }, 429)
      : json({ error: 'daily_cap' }, 429);
  }

  let txHash: string;
  try {
    txHash = await deps.payout.send(to, ethToWei(dropEth));
  } catch {
    // Error messages from the RPC can quote the address, so only a fixed word is logged.
    log('payout_failed');
    await deps.store.release(session.fp, now);
    return json({ error: 'payout_failed' }, 502);
  }

  // The tx hash goes back to this browser only. It is not stored or logged.
  return json({ txHash, amountEth: dropEth }, 200, { 'Set-Cookie': cookie(SESSION_COOKIE, '', 0) });
}
