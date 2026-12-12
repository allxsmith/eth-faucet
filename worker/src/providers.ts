import type { Env } from './env';

/** Sign-ins that go through OAuth. */
export type OAuthProvider = 'github' | 'x';
/** Every way to sign in: OAuth, or a wallet signature for an ENS name. */
export type Provider = OAuthProvider | 'ens';
export const PROVIDERS: readonly Provider[] = ['github', 'x', 'ens'];

export function isOAuthProvider(value: string): value is OAuthProvider {
  return value === 'github' || value === 'x';
}

/** What the faucet keeps from a sign-in, in memory only: a stable id and a yes/no. */
export interface ProviderAccount {
  id: string;
  paid: boolean;
  /** When the account was made, in Unix seconds, or null if the provider didn't say. */
  createdAt: number | null;
}

/** An ISO date from a provider as Unix seconds, or null. */
export function parseCreatedAt(value: unknown): number | null {
  if (typeof value !== 'string') return null;
  const ms = Date.parse(value);
  return Number.isFinite(ms) ? Math.floor(ms / 1000) : null;
}

/**
 * GitHub personal plan names that count as paid. "pro" is GitHub Pro;
 * micro, small, medium and large are older paid personal plans that some
 * accounts still have. GitHub Education gives students and teachers Pro for
 * free, and the API can't tell those accounts apart from paying ones.
 */
export const DEFAULT_GITHUB_PAID_PLANS = ['pro', 'micro', 'small', 'medium', 'large'];

/** X subscription types that count: Premium and Premium+. Basic doesn't. */
const X_PREMIUM_SUBSCRIPTIONS = new Set(['premium', 'premiumplus']);
/**
 * Fallback when X leaves out subscription_type: the blue checkmark comes only
 * with Premium or Premium+. Business (Verified Organizations) and government
 * checkmarks don't count.
 */
const X_PREMIUM_VERIFIED_TYPES = new Set(['blue']);

export function isPaidGithub(
  user: { plan?: { name?: string | null } | null },
  paidPlans: readonly string[] = DEFAULT_GITHUB_PAID_PLANS
): boolean {
  const name = user.plan?.name?.trim().toLowerCase();
  return !!name && paidPlans.includes(name);
}

export function isPremiumX(user: { subscription_type?: string | null; verified_type?: string | null }): boolean {
  const subscription = user.subscription_type?.trim().toLowerCase();
  if (subscription) return X_PREMIUM_SUBSCRIPTIONS.has(subscription);
  const verified = user.verified_type?.trim().toLowerCase();
  return !!verified && X_PREMIUM_VERIFIED_TYPES.has(verified);
}

export function githubPaidPlans(env: Env): string[] {
  const configured = env.GITHUB_PAID_PLANS?.split(',')
    .map(name => name.trim().toLowerCase())
    .filter(Boolean);
  return configured && configured.length > 0 ? configured : DEFAULT_GITHUB_PAID_PLANS;
}

export function isConfigured(provider: Provider, env: Env): boolean {
  if (provider === 'github') return !!(env.GITHUB_CLIENT_ID && env.GITHUB_CLIENT_SECRET);
  if (provider === 'x') return !!(env.X_CLIENT_ID && env.X_CLIENT_SECRET);
  return !!env.MAINNET_RPC_URL;
}

export function callbackUrl(provider: OAuthProvider, env: Env): string {
  return `${env.SITE_URL.replace(/\/+$/, '')}/api/auth/${provider}/callback`;
}

/**
 * Where to send the browser to sign in. Scopes are the smallest that show
 * whether the account is paid: GitHub's read:user returns the plan on
 * GET /user; X needs users.read and tweet.read for GET /2/users/me.
 */
export function authorizeUrl(
  provider: OAuthProvider,
  env: Env,
  state: string,
  codeChallenge: string
): string {
  const url =
    provider === 'github'
      ? new URL('https://github.com/login/oauth/authorize')
      : new URL('https://x.com/i/oauth2/authorize');
  const params = url.searchParams;
  if (provider === 'github') {
    params.set('client_id', env.GITHUB_CLIENT_ID ?? '');
    params.set('scope', 'read:user');
    params.set('allow_signup', 'false');
  } else {
    params.set('response_type', 'code');
    params.set('client_id', env.X_CLIENT_ID ?? '');
    params.set('scope', 'users.read tweet.read');
  }
  params.set('redirect_uri', callbackUrl(provider, env));
  params.set('state', state);
  params.set('code_challenge', codeChallenge);
  params.set('code_challenge_method', 'S256');
  return url.toString();
}

type Fetch = typeof fetch;

class ProviderError extends Error {
  constructor(step: string, status: number) {
    super(`${step} failed (${status})`);
    this.name = 'ProviderError';
  }
}

/** Thrown when the account lookup was skipped because its daily budget is spent. */
export class LookupBudgetSpent extends Error {
  constructor() {
    super('Lookup budget spent');
    this.name = 'LookupBudgetSpent';
  }
}

export interface FetchAccountOptions {
  /**
   * Runs after a good token exchange and before X's billed account lookup.
   * Return false to skip the lookup (fetchAccount then throws LookupBudgetSpent).
   */
  beforeBilledLookup?: () => Promise<boolean>;
}

/**
 * Trades the OAuth code for a token, reads the account, and returns only its
 * id and whether it is paid. The token is used once and then dropped: it is
 * never stored or logged.
 */
export async function fetchAccount(
  provider: OAuthProvider,
  env: Env,
  code: string,
  codeVerifier: string,
  fetchImpl: Fetch = fetch,
  options: FetchAccountOptions = {}
): Promise<ProviderAccount> {
  return provider === 'github'
    ? fetchGithubAccount(env, code, codeVerifier, fetchImpl)
    : fetchXAccount(env, code, codeVerifier, fetchImpl, options);
}

async function fetchGithubAccount(
  env: Env,
  code: string,
  codeVerifier: string,
  fetchImpl: Fetch
): Promise<ProviderAccount> {
  const tokenResponse = await fetchImpl('https://github.com/login/oauth/access_token', {
    method: 'POST',
    headers: { Accept: 'application/json', 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: env.GITHUB_CLIENT_ID ?? '',
      client_secret: env.GITHUB_CLIENT_SECRET ?? '',
      code,
      redirect_uri: callbackUrl('github', env),
      code_verifier: codeVerifier,
    }),
  });
  const token = (await tokenResponse.json().catch(() => ({}))) as { access_token?: string };
  if (!tokenResponse.ok || !token.access_token) {
    throw new ProviderError('GitHub token exchange', tokenResponse.status);
  }

  const userResponse = await fetchImpl('https://api.github.com/user', {
    headers: {
      Authorization: `Bearer ${token.access_token}`,
      Accept: 'application/vnd.github+json',
      'User-Agent': 'cosmic-whale-faucet',
      'X-GitHub-Api-Version': '2022-11-28',
    },
  });
  if (!userResponse.ok) throw new ProviderError('GitHub user lookup', userResponse.status);
  const user = (await userResponse.json()) as {
    id?: number;
    plan?: { name?: string } | null;
    created_at?: string;
  };
  if (typeof user.id !== 'number') throw new ProviderError('GitHub user lookup', 502);
  return {
    id: String(user.id),
    paid: isPaidGithub(user, githubPaidPlans(env)),
    createdAt: parseCreatedAt(user.created_at),
  };
}

async function fetchXAccount(
  env: Env,
  code: string,
  codeVerifier: string,
  fetchImpl: Fetch,
  options: FetchAccountOptions
): Promise<ProviderAccount> {
  const basic = btoa(`${env.X_CLIENT_ID ?? ''}:${env.X_CLIENT_SECRET ?? ''}`);
  const tokenResponse = await fetchImpl('https://api.x.com/2/oauth2/token', {
    method: 'POST',
    headers: {
      Authorization: `Basic ${basic}`,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: new URLSearchParams({
      grant_type: 'authorization_code',
      code,
      redirect_uri: callbackUrl('x', env),
      code_verifier: codeVerifier,
    }),
  });
  const token = (await tokenResponse.json().catch(() => ({}))) as { access_token?: string };
  if (!tokenResponse.ok || !token.access_token) {
    throw new ProviderError('X token exchange', tokenResponse.status);
  }
  // The token exchange is free; the lookup below is billed per call.
  if (options.beforeBilledLookup && !(await options.beforeBilledLookup())) throw new LookupBudgetSpent();

  const userResponse = await fetchImpl(
    // created_at rides on the same billed read; X bills per user, not per field.
    'https://api.x.com/2/users/me?user.fields=subscription_type,verified_type,created_at',
    { headers: { Authorization: `Bearer ${token.access_token}` } }
  );
  if (!userResponse.ok) throw new ProviderError('X user lookup', userResponse.status);
  const body = (await userResponse.json()) as {
    data?: { id?: string; subscription_type?: string; verified_type?: string; created_at?: string };
  };
  if (!body.data?.id) throw new ProviderError('X user lookup', 502);
  return { id: body.data.id, paid: isPremiumX(body.data), createdAt: parseCreatedAt(body.data.created_at) };
}
