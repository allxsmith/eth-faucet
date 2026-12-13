import type { Env } from './env';
import { PROVIDERS } from './providers';

/**
 * Anonymous funnel counts in Workers Analytics Engine (the FUNNEL binding).
 *
 * One data point per sign-in or claim request, with only:
 *   blob1 step     signin_start | signin_finish | ens_challenge | ens_verify | claim
 *   blob2 method   github | x | ens, or "-" for a claim
 *   blob3 outcome  "ok" or the fixed error word the page gets back
 *   blob4 country  two-letter country Cloudflare reports for sign-in steps, "-" for a claim
 *   double1        1 (so SUM(_sample_interval * double1) counts requests)
 *
 * Never an IP, cookie, account id, username, email, fingerprint, ENS name,
 * wallet or tx hash. A claim carries neither the method nor the country, so
 * its time can't be lined up with a transfer on-chain to say how or from
 * where that wallet signed in.
 */

/** The Analytics Engine method the worker uses, so tests can swap in a fake. */
export interface AnalyticsLike {
  writeDataPoint(point: { blobs?: string[]; doubles?: number[]; indexes?: string[] }): void;
}

export type FunnelStep = 'signin_start' | 'signin_finish' | 'ens_challenge' | 'ens_verify' | 'claim';

export interface FunnelEvent {
  step: FunnelStep;
  method: string;
  outcome: string;
  country: string;
}

/** Error words are the server's own fixed strings; anything else is counted as "error". */
const WORD = /^[a-z][a-z0-9_-]{0,39}$/;

/** The funnel step a request is, or null for every other request (pages, stats, status). */
export function funnelStep(request: Request): { step: FunnelStep; method: string } | null {
  const path = new URL(request.url).pathname;
  const oauth = path.match(/^\/api\/auth\/([a-z]+)\/(start|callback)$/);
  if (oauth && request.method === 'GET') {
    const method = (PROVIDERS as readonly string[]).includes(oauth[1]) ? oauth[1] : 'other';
    return { step: oauth[2] === 'start' ? 'signin_start' : 'signin_finish', method };
  }
  const ens = path.match(/^\/api\/auth\/ens\/(challenge|verify)$/);
  if (ens && request.method === 'POST') {
    return { step: ens[1] === 'challenge' ? 'ens_challenge' : 'ens_verify', method: 'ens' };
  }
  if (path === '/api/claim' && request.method === 'POST') return { step: 'claim', method: '-' };
  return null;
}

/** "ok", or the fixed error word from the response, read from a copy so the page still gets the body. */
async function outcomeOf(response: Response, siteOrigin: string): Promise<string> {
  const location = response.headers.get('Location');
  if (response.status >= 300 && response.status < 400 && location) {
    const target = new URL(location, siteOrigin);
    // Off to GitHub or X to sign in: the start step worked.
    if (target.origin !== siteOrigin) return 'ok';
    const auth = target.searchParams.get('auth') ?? '';
    return WORD.test(auth) ? auth : 'error';
  }
  if (response.ok) return 'ok';
  try {
    const body = (await response.clone().json()) as { error?: unknown };
    return typeof body.error === 'string' && WORD.test(body.error) ? body.error : 'error';
  } catch {
    return 'error';
  }
}

function countryOf(request: Request): string {
  const country = (request as Request & { cf?: { country?: unknown } }).cf?.country;
  return typeof country === 'string' && /^[A-Z][A-Z0-9]$/.test(country) ? country : 'XX';
}

/** The event to count for this request and response, or null when it isn't a funnel step. */
export async function funnelEvent(request: Request, response: Response, siteOrigin: string): Promise<FunnelEvent | null> {
  const step = funnelStep(request);
  if (!step) return null;
  return {
    step: step.step,
    method: step.method,
    outcome: await outcomeOf(response, siteOrigin),
    country: step.step === 'claim' ? '-' : countryOf(request),
  };
}

/** Counts the request in Analytics Engine. Never throws: counting must not break a sign-in or claim. */
export async function recordFunnel(request: Request, response: Response, env: Env): Promise<void> {
  if (!env.FUNNEL) return;
  try {
    const event = await funnelEvent(request, response, new URL(env.SITE_URL).origin);
    if (!event) return;
    env.FUNNEL.writeDataPoint({
      indexes: [event.step],
      blobs: [event.step, event.method, event.outcome, event.country],
      doubles: [1],
    });
  } catch {
    // Analytics Engine down or over its free daily limit: skip the count.
  }
}
