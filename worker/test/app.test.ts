import { verifyMessage, type Address } from 'viem';
import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { dailyVisitorSubject, handle, rateLimitSubject, type CacheLike, type Deps, type LogEvent } from '../src/app';
import type { EnsVerifier } from '../src/ens';
import type { Env, RateLimitLike } from '../src/env';
import type { Payout, SendResult } from '../src/payout';
import { createChainReader, type ChainReader, type StatsBody } from '../src/stats';
import { createD1Store } from '../src/store';
import { signToken } from '../src/crypto';
import { createTestDb } from './sqlite';

const SITE = 'https://faucet.example.com';
const WALLET = '0x1234567890abcdef1234567890ABCDEF12345678';
const WALLET_2 = '0x2222222222222222222222222222222222222222';
/** Where the fake resolver sends every .eth name. */
const NAME_WALLET = '0x3333333333333333333333333333333333333333';
const TX = `0x${'ab'.repeat(32)}` as const;
const GITHUB_ID = 583231;
const X_ID = '1849234';
const IP = '203.0.113.7';
/** The GitHub account's verified primary email in the fakes. */
const GITHUB_EMAIL = 'Big.Whale+gh@gmail.com';
/** The X account's confirmed email: a different spelling of the same Gmail inbox. */
const X_EMAIL = 'bigwhale@googlemail.com';
/** The 24-hour "this browser claimed" cookie. Tests drop it to stand for another person's browser. */
const CLAIMED = '__Host-cwf_claimed';

/** A rate limiter that lets `allowed` requests through per key, and remembers the keys. */
function fakeLimiter(allowed: number): RateLimitLike & { keys: string[] } {
  const seen = new Map<string, number>();
  const keys: string[] = [];
  return {
    keys,
    async limit({ key }) {
      keys.push(key);
      const count = (seen.get(key) ?? 0) + 1;
      seen.set(key, count);
      return { success: count <= allowed };
    },
  };
}

function setup(options: {
  githubPlan?: string | null;
  xSubscription?: string;
  /** Who owns every .eth name, or a wallet per name. */
  ensOwner?: Address | null | Record<string, Address>;
  payout?: SendResult['status'] | 'throws' | 'gas_too_high' | 'fees_too_high';
  env?: Partial<Env>;
  chain?: ChainReader;
  cache?: CacheLike;
} = {}) {
  const { db, raw } = createTestDb();
  /** What the worker wrote to the FUNNEL Analytics Engine dataset. */
  const points: { blobs?: string[]; doubles?: number[]; indexes?: string[] }[] = [];
  const env: Env = {
    FUNNEL: { writeDataPoint: point => points.push(point) },
    DB: db,
    SITE_URL: SITE,
    FINGERPRINT_SECRET: 'fingerprint-secret',
    SESSION_SECRET: 'session-secret',
    GITHUB_CLIENT_ID: 'gh-id',
    GITHUB_CLIENT_SECRET: 'gh-secret',
    X_CLIENT_ID: 'x-id',
    X_CLIENT_SECRET: 'x-secret',
    FAUCET_PRIVATE_KEY: '0x00',
    SEPOLIA_RPC_URL: 'https://rpc.example',
    MAINNET_RPC_URL: 'https://mainnet.example',
    ...options.env,
  };
  let clock = 1_800_000_000_000;
  const logs: LogEvent[] = [];
  const sent: { to: string; wei: bigint }[] = [];
  const resolved: string[] = [];
  const siteverifyBodies: string[] = [];
  const mainnetReads: string[] = [];
  /** How the next payouts go. Tests may change it. */
  const state = {
    payout: options.payout ?? 'sent',
    ip: IP,
    /** Cloudflare's request.cf for the next requests (network number, country). */
    cf: undefined as { asn?: number; country?: string } | undefined,
    /** The receiving wallet's mainnet balance, or 'throws' for a failed read. */
    mainnetWei: 10n ** 18n as bigint | 'throws',
    /** When the GitHub and X accounts were made (ISO), or undefined to leave it out. */
    createdAt: '2015-01-01T00:00:00Z' as string | undefined,
    /** What Cloudflare's siteverify answers. */
    siteverify: { status: 200, hostname: 'faucet.example.com', action: 'claim' },
    /** What GitHub's GET /user/emails answers (with githubEmailsStatus). */
    githubEmails: [{ email: GITHUB_EMAIL, verified: true, primary: true, visibility: 'private' }] as unknown,
    githubEmailsStatus: 200,
    /** The X account's confirmed_email, or undefined to leave it out. */
    xEmail: X_EMAIL as string | undefined,
  };
  const providerFetch = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input);
    if (url.includes('access_token') || url.includes('oauth2/token')) {
      // A made-up code fails the (free) token exchange.
      if (String(init?.body).includes('code=made-up')) return Response.json({ error: 'invalid_grant' }, { status: 400 });
      return Response.json({ access_token: 'provider-token' });
    }
    if (url === 'https://api.github.com/user') {
      return Response.json({
        id: GITHUB_ID,
        login: 'whalefan',
        plan: { name: options.githubPlan ?? 'pro' },
        created_at: state.createdAt,
      });
    }
    if (url === 'https://api.github.com/user/emails?per_page=100') {
      return Response.json(state.githubEmails, { status: state.githubEmailsStatus });
    }
    if (url.startsWith('https://api.x.com/2/users/me')) {
      // Like X: confirmed_email only when asked for, and only if there is one.
      const askedForEmail = new URL(url).searchParams.get('user.fields')?.split(',').includes('confirmed_email');
      return Response.json({
        data: {
          id: X_ID,
          username: 'whalefan',
          subscription_type: options.xSubscription ?? 'Premium',
          created_at: state.createdAt,
          ...(askedForEmail && state.xEmail ? { confirmed_email: state.xEmail } : {}),
        },
      });
    }
    if (url === 'https://challenges.cloudflare.com/turnstile/v0/siteverify') {
      siteverifyBodies.push(String(init?.body));
      const token = new URLSearchParams(String(init?.body)).get('response');
      if (state.siteverify.status !== 200) return new Response('down', { status: state.siteverify.status });
      return Response.json({
        success: token === 'human-token',
        hostname: state.siteverify.hostname,
        action: state.siteverify.action,
      });
    }
    return new Response('nope', { status: 404 });
  }) as unknown as typeof fetch;
  const payout: Payout = {
    resolve: async recipient => {
      resolved.push(recipient);
      return recipient.endsWith('.eth') ? (NAME_WALLET as Address) : (recipient as Address);
    },
    send: async (to, wei) => {
      if (state.payout === 'throws') throw new Error(`insufficient funds for transfer to ${to}`);
      if (state.payout === 'not_sent') return { status: 'not_sent' };
      if (state.payout === 'gas_too_high' || state.payout === 'fees_too_high') {
        return { status: 'not_sent', reason: state.payout };
      }
      if (state.payout === 'unknown') return { status: 'unknown' };
      sent.push({ to, wei });
      return { status: 'sent', hash: TX };
    },
    mainnetBalanceWei: async address => {
      mainnetReads.push(address);
      if (env.MAINNET_RPC_URL === undefined) return null;
      if (state.mainnetWei === 'throws') throw new Error(`rpc down for ${address}`);
      return state.mainnetWei;
    },
  };
  const ens: EnsVerifier = {
    ownerOf: async name =>
      (typeof options.ensOwner === 'object' ? options.ensOwner?.[name] : options.ensOwner) ?? null,
    verifySignature: (address, message, signature) => verifyMessage({ address, message, signature }),
  };
  const deps: Deps = {
    store: createD1Store(db),
    payout,
    ens,
    fetch: providerFetch,
    chain: options.chain,
    cache: options.cache,
    now: () => clock,
    log: event => logs.push(event),
  };

  /** A browser that keeps cookies between requests. */
  const jar = new Map<string, string>();
  async function request(path: string, init: RequestInit = {}) {
    const headers = new Headers(init.headers);
    headers.set('CF-Connecting-IP', state.ip);
    if (jar.size) headers.set('Cookie', [...jar].map(([k, v]) => `${k}=${v}`).join('; '));
    const req = new Request(`${SITE}${path}`, { ...init, headers });
    if (state.cf) Object.defineProperty(req, 'cf', { value: state.cf });
    const response = await handle(req, env, deps);
    for (const value of response.headers.getSetCookie()) {
      const [pair] = value.split(';');
      const [name, ...rest] = pair.split('=');
      const cookieValue = rest.join('=');
      if (/Max-Age=0/.test(value) || !cookieValue) jar.delete(name);
      else jar.set(name, cookieValue);
    }
    return response;
  }

  async function signIn(provider: 'github' | 'x', options: { state?: string } = {}) {
    const start = await request(`/api/auth/${provider}/start`);
    const authorize = new URL(start.headers.get('Location')!);
    const state = options.state ?? authorize.searchParams.get('state')!;
    const back = await request(`/api/auth/${provider}/callback?code=one-time-code&state=${state}`);
    return new URL(back.headers.get('Location')!);
  }

  function postJson(path: string, body: unknown, origin = SITE) {
    return request(path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: origin },
      body: JSON.stringify(body),
    });
  }

  const claim = (recipient: string, origin = SITE) => postJson('/api/claim', { recipient }, origin);

  const xLookups = () =>
    (providerFetch as unknown as ReturnType<typeof vi.fn>).mock.calls.filter(([input]) =>
      String(input).startsWith('https://api.x.com/2/users/me')
    ).length;

  return {
    env, raw, deps, logs, points, sent, resolved, siteverifyBodies, mainnetReads, jar, state, request, signIn, claim, postJson, xLookups,
    advance: (seconds: number) => (clock += seconds * 1000),
  };
}

afterEach(() => vi.restoreAllMocks());

describe('GitHub and X sign-in', () => {
  it('lets a GitHub Pro account claim 2.5 ETH once, then refuses for 24 hours', async () => {
    const app = setup();
    const back = await app.signIn('github');
    expect(back.searchParams.get('auth')).toBe('ok');
    expect(back.hash).toBe('#claim');

    const status = await (await app.request('/api/status')).json();
    expect(status.signedIn.provider).toBe('github');
    expect(status.dropEth).toBe(2.5);

    const first = await app.claim(WALLET);
    expect(first.status).toBe(200);
    expect(await first.json()).toEqual({ txHash: TX, amountEth: 2.5 });
    expect(app.sent).toEqual([{ to: WALLET, wei: 25n * 10n ** 17n }]);
    // The session ends with the claim.
    expect(app.jar.has('__Host-cwf_session')).toBe(false);

    // Even from another browser, the account itself is refused for 24 hours.
    app.jar.delete(CLAIMED);
    const again = await app.signIn('github');
    expect(again.searchParams.get('auth')).toBe('cooldown');
    expect(Number(again.searchParams.get('next'))).toBe(1_800_000_000 + 86_400);

    app.advance(86_400);
    expect((await app.signIn('github')).searchParams.get('auth')).toBe('ok');
    expect((await app.claim(WALLET)).status).toBe(200);
  });

  it('lets an X Premium account claim', async () => {
    const app = setup({ xSubscription: 'Premium' });
    expect((await app.signIn('x')).searchParams.get('auth')).toBe('ok');
    expect((await app.claim(WALLET)).status).toBe(200);
  });

  it('turns away X Basic, which is paid but not Premium', async () => {
    const app = setup({ xSubscription: 'Basic' });
    expect((await app.signIn('x')).searchParams.get('auth')).toBe('not-paid');
    expect((await app.claim(WALLET)).status).not.toBe(200);
  });

  it('turns away free accounts', async () => {
    expect((await setup({ githubPlan: 'free' }).signIn('github')).searchParams.get('auth')).toBe('not-paid');
    expect((await setup({ xSubscription: 'None' }).signIn('x')).searchParams.get('auth')).toBe('not-paid');
  });

  it('refuses a callback whose state does not match', async () => {
    const app = setup();
    const back = await app.signIn('github', { state: 'forged' });
    expect(back.searchParams.get('auth')).toBe('error');
    expect(app.logs).toContain('oauth_state_mismatch');
  });

  it('hides a provider that has no OAuth app set up', async () => {
    const app = setup({ env: { X_CLIENT_ID: undefined, X_CLIENT_SECRET: undefined, MAINNET_RPC_URL: undefined } });
    expect((await app.request('/api/auth/x/start')).status).toBe(404);
    expect((await (await app.request('/api/status')).json()).providers).toEqual(['github']);
  });
});

describe('one claim a day per email, across GitHub and X', () => {
  const emailOn = { env: { X_REQUEST_EMAIL: 'true' } };

  it('reads the GitHub email with user:email, and asks X for it only with X_REQUEST_EMAIL on', async () => {
    const off = setup();
    expect(new URL((await off.request('/api/auth/github/start')).headers.get('Location')!).searchParams.get('scope')).toBe(
      'read:user user:email'
    );
    expect(new URL((await off.request('/api/auth/x/start')).headers.get('Location')!).searchParams.get('scope')).toBe(
      'users.read tweet.read'
    );
    await off.signIn('x');
    const xCalls = (off.deps.fetch as unknown as ReturnType<typeof vi.fn>).mock.calls.map(([input]) => String(input));
    expect(xCalls.find(url => url.includes('/2/users/me'))).not.toContain('confirmed_email');

    const on = setup(emailOn);
    expect(new URL((await on.request('/api/auth/x/start')).headers.get('Location')!).searchParams.get('scope')).toBe(
      'users.read tweet.read users.email'
    );
    await on.signIn('x');
    const onCalls = (on.deps.fetch as unknown as ReturnType<typeof vi.fn>).mock.calls.map(([input]) => String(input));
    expect(onCalls.find(url => url.includes('/2/users/me'))).toContain('confirmed_email');
    // Still one billed X lookup per sign-in.
    expect(on.xLookups()).toBe(1);
  });

  it('refuses X sign-in after GitHub claimed with the same email, and says when', async () => {
    const app = setup(emailOn);
    await app.signIn('github');
    expect((await app.claim(WALLET)).status).toBe(200);
    app.jar.delete(CLAIMED);

    const back = await app.signIn('x');
    expect(back.searchParams.get('auth')).toBe('email-cooldown');
    expect(back.searchParams.get('provider')).toBe('x');
    expect(Number(back.searchParams.get('next'))).toBe(1_800_000_000 + 86_400);
    expect(app.jar.has('__Host-cwf_session')).toBe(false);

    // After 24 hours the email can claim again.
    app.advance(86_400);
    expect((await app.signIn('x')).searchParams.get('auth')).toBe('ok');
    expect((await app.claim(WALLET_2)).status).toBe(200);
  });

  it('refuses the second claim when both sessions were open before either claimed', async () => {
    const app = setup(emailOn);
    // Two browsers, one person: signed in to X in one and GitHub in the other.
    expect((await app.signIn('x')).searchParams.get('auth')).toBe('ok');
    const xSession = app.jar.get('__Host-cwf_session')!;
    expect((await app.signIn('github')).searchParams.get('auth')).toBe('ok');
    expect((await app.claim(WALLET)).status).toBe(200);

    app.jar.delete(CLAIMED);
    app.jar.set('__Host-cwf_session', xSession);
    const second = await app.claim(WALLET_2);
    expect(second.status).toBe(429);
    expect(await second.json()).toEqual({ error: 'email_cooldown', nextClaimAt: 1_800_000_000 + 86_400 });
    expect(app.logs).toContain('email_cooldown');
    expect(app.sent).toHaveLength(1);
  });

  it('gives everything back when the email is taken between the early check and the hold', async () => {
    const app = setup(emailOn);
    await app.signIn('x');
    const xSession = app.jar.get('__Host-cwf_session')!;
    app.jar.clear();
    await app.signIn('github');
    expect((await app.claim(WALLET)).status).toBe(200);

    // The X session claims as if the early check had run just before the
    // GitHub claim landed: only the atomic hold stands in the way now.
    app.jar.clear();
    app.jar.set('__Host-cwf_session', xSession);
    app.deps.store.lastEmailClaim = async () => null;
    const refused = await app.claim(WALLET_2);
    expect(refused.status).toBe(429);
    expect((await refused.json()).error).toBe('email_cooldown');
    // The X account's claim and WALLET_2's mark went back with it.
    expect(app.raw.prepare('SELECT COUNT(*) AS n FROM claims').get()).toEqual({ n: 1 });
    expect(app.raw.prepare('SELECT COUNT(*) AS n FROM daily_marks').get()).toEqual({ n: 1 });
    expect(app.sent).toHaveLength(1);
  });

  it('lets GitHub and X with different emails each claim', async () => {
    const app = setup(emailOn);
    app.state.xEmail = 'someone-else@example.com';
    await app.signIn('github');
    expect((await app.claim(WALLET)).status).toBe(200);
    app.jar.delete(CLAIMED);
    expect((await app.signIn('x')).searchParams.get('auth')).toBe('ok');
    expect((await app.claim(WALLET_2)).status).toBe(200);
  });

  it("doesn't fail X sign-in when X gives no email; that sign-in skips the email check", async () => {
    const app = setup(emailOn);
    app.state.xEmail = undefined;
    await app.signIn('github');
    expect((await app.claim(WALLET)).status).toBe(200);
    app.jar.delete(CLAIMED);
    expect((await app.signIn('x')).searchParams.get('auth')).toBe('ok');
    expect((await app.claim(WALLET_2)).status).toBe(200);
    expect(app.raw.prepare('SELECT COUNT(*) AS n FROM email_claims').get()).toEqual({ n: 1 });
  });

  it('leaves X out of the email check while X_REQUEST_EMAIL is off', async () => {
    const app = setup();
    await app.signIn('github');
    expect((await app.claim(WALLET)).status).toBe(200);
    app.jar.delete(CLAIMED);
    expect((await app.signIn('x')).searchParams.get('auth')).toBe('ok');
    expect((await app.claim(WALLET_2)).status).toBe(200);
  });

  it('signs in a GitHub account with no verified email, without the email check', async () => {
    const app = setup(emailOn);
    app.state.githubEmails = [{ email: GITHUB_EMAIL, verified: false, primary: true }];
    expect((await app.signIn('github')).searchParams.get('auth')).toBe('ok');
    expect((await app.claim(WALLET)).status).toBe(200);
    expect(app.raw.prepare('SELECT COUNT(*) AS n FROM email_claims').get()).toEqual({ n: 0 });
  });

  it("fails GitHub sign-in when the emails can't be read, so the check can't be skipped", async () => {
    for (const broken of [{ githubEmailsStatus: 403 }, { githubEmails: { message: 'odd answer' } }]) {
      const app = setup();
      Object.assign(app.state, broken);
      const back = await app.signIn('github');
      expect(back.searchParams.get('auth')).toBe('error');
      expect(app.logs).toContain('provider_failed');
      expect(app.jar.has('__Host-cwf_session')).toBe(false);
    }
  });

  /** A GitHub account whose X account is on its second email, not its primary one. */
  const SECOND_EMAIL = [
    { email: 'work@example.com', verified: true, primary: true },
    { email: GITHUB_EMAIL, verified: true, primary: false },
  ];

  it("refuses X on any of the GitHub account's verified emails, whichever claims first", async () => {
    for (const [first, second] of [['github', 'x'], ['x', 'github']] as const) {
      const app = setup(emailOn);
      app.state.githubEmails = SECOND_EMAIL;
      await app.signIn(first);
      expect((await app.claim(WALLET)).status).toBe(200);
      app.jar.delete(CLAIMED);
      const back = await app.signIn(second);
      expect(back.searchParams.get('auth')).toBe('email-cooldown');
      expect(Number(back.searchParams.get('next'))).toBe(1_800_000_000 + 86_400);
      expect(app.sent).toHaveLength(1);
      // After 24 hours either can claim again.
      app.advance(86_400);
      expect((await app.signIn(second)).searchParams.get('auth')).toBe('ok');
      expect((await app.claim(WALLET_2)).status).toBe(200);
    }
  });

  it('pays one of two open sessions that share a second email, even past the early check, and leaves no half-held emails', async () => {
    for (const [first, second] of [['github', 'x'], ['x', 'github']] as const) {
      const app = setup(emailOn);
      app.state.githubEmails = SECOND_EMAIL;
      await app.signIn(second);
      const waiting = app.jar.get('__Host-cwf_session')!;
      await app.signIn(first);
      expect((await app.claim(WALLET)).status).toBe(200);
      const held = app.raw.prepare('SELECT * FROM email_claims ORDER BY fingerprint').all();
      expect(held).toHaveLength(first === 'github' ? 2 : 1);

      // As if both claims had passed the early check at the same moment.
      app.jar.delete(CLAIMED);
      app.jar.set('__Host-cwf_session', waiting);
      app.deps.store.lastEmailClaim = async () => null;
      const refused = await app.claim(WALLET_2);
      expect(refused.status).toBe(429);
      expect((await refused.json()).error).toBe('email_cooldown');
      expect(app.sent).toHaveLength(1);
      expect(app.raw.prepare('SELECT * FROM email_claims ORDER BY fingerprint').all()).toEqual(held);
      expect(app.raw.prepare('SELECT COUNT(*) AS n FROM claims').get()).toEqual({ n: 1 });
      expect(app.raw.prepare('SELECT COUNT(*) AS n FROM daily_marks').get()).toEqual({ n: 1 });
    }
  });

  it('gives every email back when the payout was not sent', async () => {
    const app = setup({ ...emailOn, payout: 'not_sent' });
    app.state.githubEmails = SECOND_EMAIL;
    await app.signIn('github');
    expect((await app.claim(WALLET)).status).toBe(502);
    expect(app.raw.prepare('SELECT COUNT(*) AS n FROM email_claims').get()).toEqual({ n: 0 });
  });

  it('turns away a GitHub account with more emails than it can check, and fits the most it can in a cookie', async () => {
    const app = setup(emailOn);
    const emails = (count: number) =>
      Array.from({ length: count }, (_, i) => ({ email: `pod${i}@example.com`, verified: true, primary: i === 0 }));
    app.state.githubEmails = emails(31);
    expect((await app.signIn('github')).searchParams.get('auth')).toBe('too-many-emails');
    expect(app.logs).toContain('too_many_emails');
    expect(app.jar.has('__Host-cwf_session')).toBe(false);

    app.state.githubEmails = emails(30);
    expect((await app.signIn('github')).searchParams.get('auth')).toBe('ok');
    // Browsers drop a cookie over 4096 bytes, name and attributes included.
    expect(app.jar.get('__Host-cwf_session')!.length).toBeLessThan(3900);
    expect((await app.claim(WALLET)).status).toBe(200);
    expect(app.raw.prepare('SELECT COUNT(*) AS n FROM email_claims').get()).toEqual({ n: 30 });
  });

  it('still takes a session opened before the update, with its one email as text', async () => {
    const app = setup(emailOn);
    await app.signIn('x');
    const payload = JSON.parse(
      Buffer.from(app.jar.get('__Host-cwf_session')!.split('.')[0], 'base64url').toString('utf8')
    );
    const older = await signToken({ ...payload, ef: payload.ef[0] }, 'session-secret');
    app.jar.set('__Host-cwf_session', older);
    expect((await app.claim(WALLET)).status).toBe(200);
    expect(app.raw.prepare('SELECT fingerprint FROM email_claims').all()).toEqual([{ fingerprint: payload.ef[0] }]);
    app.jar.clear();
    expect((await app.signIn('github')).searchParams.get('auth')).toBe('email-cooldown');
    // Anything else in its place isn't a session.
    for (const ef of [7, [7], { a: 'b' }]) {
      app.jar.set('__Host-cwf_session', await signToken({ ...payload, ef }, 'session-secret'));
      expect((await app.claim(WALLET_2)).status).toBe(401);
    }
  });

  it('gives the email back when the payout was not sent, so it can try again', async () => {
    const app = setup({ ...emailOn, payout: 'not_sent' });
    await app.signIn('github');
    expect((await app.claim(WALLET)).status).toBe(502);
    expect(app.raw.prepare('SELECT COUNT(*) AS n FROM email_claims').get()).toEqual({ n: 0 });
    app.state.payout = 'sent';
    app.jar.delete(CLAIMED);
    expect((await app.signIn('x')).searchParams.get('auth')).toBe('ok');
    expect((await app.claim(WALLET)).status).toBe(200);
  });

  it('keeps the email claim when a send may have gone out', async () => {
    const app = setup({ ...emailOn, payout: 'unknown' });
    await app.signIn('github');
    expect((await app.claim(WALLET)).status).toBe(502);
    app.jar.delete(CLAIMED);
    expect((await app.signIn('x')).searchParams.get('auth')).toBe('email-cooldown');
  });

  it('keeps ENS sign-ins out of the email check', async () => {
    const app = setup({ ...emailOn, ensOwner: owner.address });
    await app.signIn('github');
    expect((await app.claim(WALLET)).status).toBe(200);
    app.jar.delete(CLAIMED);
    const challenge = await app.postJson('/api/auth/ens/challenge', { name: 'whale.eth', address: owner.address });
    const { message } = await challenge.json();
    await app.postJson('/api/auth/ens/verify', { signature: await owner.signMessage({ message }) });
    expect((await app.claim(WALLET_2)).status).toBe(200);
  });

  it('puts only a keyed hash of the email in the session cookie and the database', async () => {
    const consoleSpies = (['log', 'info', 'warn', 'error', 'debug'] as const).map(level =>
      vi.spyOn(console, level).mockImplementation(() => {})
    );
    const app = setup(emailOn);
    await app.signIn('x');
    const session = app.jar.get('__Host-cwf_session')!;
    const payload = JSON.parse(Buffer.from(session.split('.')[0], 'base64url').toString('utf8'));
    expect(Object.keys(payload).sort()).toEqual(['ef', 'exp', 'fp', 'provider']);
    expect(payload.ef).toEqual([expect.stringMatching(/^[0-9a-f]{64}$/)]);
    const [ef] = payload.ef;
    expect((await app.claim(WALLET)).status).toBe(200);
    app.jar.delete(CLAIMED);
    expect((await app.signIn('github')).searchParams.get('auth')).toBe('email-cooldown');

    const rows = app.raw.prepare('SELECT * FROM email_claims').all();
    expect(rows).toEqual([{ fingerprint: ef, claimed_at: 1_800_000_000 }]);
    // Not the account fingerprint, and not a wallet mark.
    expect(app.raw.prepare('SELECT fingerprint FROM claims').all()).not.toContainEqual({ fingerprint: ef });
    expect(app.raw.prepare('SELECT mark FROM daily_marks').all()).not.toContainEqual({ mark: ef });
    const everything = JSON.stringify([
      session,
      Buffer.from(session.split('.')[0], 'base64url').toString('utf8'),
      app.raw.prepare('SELECT * FROM claims').all(),
      rows,
      app.raw.prepare('SELECT * FROM daily_marks').all(),
      app.logs,
      consoleSpies.map(spy => spy.mock.calls),
    ]).toLowerCase();
    for (const secret of [GITHUB_EMAIL, X_EMAIL, 'bigwhale', 'big.whale', 'gmail', 'googlemail']) {
      expect(everything).not.toContain(secret.toLowerCase());
    }
  });
});

describe('claims', () => {
  it('needs a session, the site origin and a JSON body', async () => {
    const app = setup();
    expect((await app.claim(WALLET)).status).toBe(401);
    await app.signIn('github');
    expect((await app.claim(WALLET, 'https://evil.example')).status).toBe(403);
    expect((await app.claim('0x123')).status).toBe(400);
    expect(app.sent).toEqual([]);
  });

  it('gives the claim back when the payout was not sent', async () => {
    const app = setup({ payout: 'not_sent' });
    await app.signIn('github');
    const failed = await app.claim(WALLET);
    expect(failed.status).toBe(502);
    expect(await failed.json()).toEqual({ error: 'payout_failed' });
    expect(app.raw.prepare('SELECT COUNT(*) AS n FROM claims').get()).toEqual({ n: 0 });
    // The session stays, so the person can simply try again.
    app.state.payout = 'sent';
    expect((await app.claim(WALLET)).status).toBe(200);
  });

  for (const outcome of ['unknown', 'throws'] as const) {
    it(`keeps the claim when the payout may have gone out (${outcome}), so it can't be paid twice`, async () => {
      const app = setup({ payout: outcome });
      await app.signIn('github');
      const unsure = await app.claim(WALLET);
      expect(unsure.status).toBe(502);
      expect(await unsure.json()).toEqual({ error: 'payout_unconfirmed' });
      expect(app.raw.prepare('SELECT COUNT(*) AS n FROM claims').get()).toEqual({ n: 1 });
      expect(app.jar.has('__Host-cwf_session')).toBe(false);
      expect(app.logs).toContain('payout_unconfirmed');
      // The wallet mark stays too, as does the browser's.
      expect(app.raw.prepare('SELECT COUNT(*) AS n FROM daily_marks').get()).toEqual({ n: 1 });
      expect(app.jar.has(CLAIMED)).toBe(true);
      // Signing in again from another browser finds the claim in place.
      app.jar.delete(CLAIMED);
      app.state.payout = 'sent';
      expect((await app.signIn('github')).searchParams.get('auth')).toBe('cooldown');
      await app.signIn('x');
      expect(await (await app.claim(WALLET)).json()).toEqual({ error: 'wallet_cooldown' });
      expect(app.sent).toEqual([]);
    });
  }

  it('stops at the daily cap', async () => {
    const app = setup({ env: { DROP_ETH: '1', DAILY_CAP_ETH: '1' } });
    await app.signIn('github');
    expect((await app.claim(WALLET)).status).toBe(200);
    app.jar.delete(CLAIMED);
    await app.signIn('x');
    // Another browser, wallet and connection, so only the cap stops it.
    app.state.ip = '198.51.100.9';
    const capped = await app.claim(WALLET_2);
    expect(capped.status).toBe(429);
    expect(await capped.json()).toEqual({ error: 'daily_cap' });
  });

  it('pays a wallet once a day, whatever account claims for it', async () => {
    const app = setup();
    await app.signIn('github');
    expect((await app.claim(WALLET)).status).toBe(200);
    app.jar.delete(CLAIMED);
    await app.signIn('x');
    app.state.ip = '198.51.100.9';
    // The same wallet in another letter case is the same wallet.
    const again = await app.claim(WALLET.toLowerCase());
    expect(again.status).toBe(429);
    expect(await again.json()).toEqual({ error: 'wallet_cooldown' });
    expect(app.logs).toContain('wallet_cooldown');
    // Nothing was used up: the X session can still claim to another wallet.
    expect((await app.claim(WALLET_2)).status).toBe(200);
    expect(app.sent.map(send => send.to)).toEqual([WALLET, WALLET_2]);
    // The next UTC day the first wallet can get ETH again.
    app.advance(86_400);
    app.state.ip = '198.51.100.30';
    await app.signIn('github');
    expect((await app.claim(WALLET)).status).toBe(200);
  });

  it('has no per-connection payout limit, so people on one shared IP can each claim', async () => {
    const app = setup();
    await app.signIn('github');
    expect((await app.claim(WALLET)).status).toBe(200);
    // Another person on the same address (a carrier, an office), with their
    // own browser, account and wallet.
    app.jar.delete(CLAIMED);
    await app.signIn('x');
    expect((await app.claim(WALLET_2)).status).toBe(200);
    expect(app.sent.map(send => send.to)).toEqual([WALLET, WALLET_2]);
  });

  it('marks the browser for 24 hours after a claim, with only a signed end time in the cookie', async () => {
    const app = setup();
    await app.signIn('github');
    const paid = await app.claim(WALLET);
    const set = paid.headers.getSetCookie().find(value => value.startsWith(`${CLAIMED}=`))!;
    expect(set).toMatch(/Max-Age=86400; HttpOnly; Secure; SameSite=Lax/);
    const [body] = app.jar.get(CLAIMED)!.split('.');
    const payload = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
    expect(payload).toEqual({ exp: 1_800_000_000 + 86_400, kind: 'claimed' });

    // Another account in the same browser is sent back before X is asked
    // (no billed lookup), and an ENS sign-in stops before the wallet signs.
    const start = await app.request('/api/auth/x/start');
    const back = new URL(start.headers.get('Location')!);
    expect(back.origin).toBe(SITE);
    expect(back.searchParams.get('auth')).toBe('browser');
    expect(back.searchParams.get('next')).toBe(String(1_800_000_000 + 86_400));
    expect(app.xLookups()).toBe(0);
    const challenge = await app.postJson('/api/auth/ens/challenge', { name: 'whale.eth', address: WALLET });
    expect(challenge.status).toBe(429);
    expect(await challenge.json()).toEqual({ error: 'browser_cooldown', nextClaimAt: 1_800_000_000 + 86_400 });

    // A session opened before the cookie came back is turned away at the claim.
    const cookie = app.jar.get(CLAIMED)!;
    app.jar.delete(CLAIMED);
    await app.signIn('x');
    app.jar.set(CLAIMED, cookie);
    app.state.ip = '198.51.100.9';
    const again = await app.claim(WALLET_2);
    expect(again.status).toBe(429);
    expect(await again.json()).toEqual({ error: 'browser_cooldown', nextClaimAt: 1_800_000_000 + 86_400 });
    expect(app.logs).toContain('browser_cooldown');
    expect(app.sent).toHaveLength(1);
    // It's a hint only: without it, the server-side checks still decide.
    app.jar.delete(CLAIMED);
    expect((await app.claim(WALLET_2)).status).toBe(200);
  });

  it("never takes another signed cookie's token as a claim session", async () => {
    const app = setup();
    await app.signIn('github');
    expect((await app.claim(WALLET)).status).toBe(200);
    // The claimed mark is signed with the same secret, but it isn't a session.
    app.jar.set('__Host-cwf_session', app.jar.get(CLAIMED)!);
    app.jar.delete(CLAIMED);
    app.state.ip = '198.51.100.9';
    const forged = await app.claim(WALLET_2);
    expect(forged.status).toBe(401);
    expect(await forged.json()).toEqual({ error: 'not_signed_in' });
    expect(app.sent).toHaveLength(1);
  });

  it('gives back what a claim took when a store write fails partway', async () => {
    const app = setup();
    await app.signIn('github');
    const reserve = app.deps.store.reserve;
    app.deps.store.reserve = async () => {
      throw new Error('D1 down');
    };
    await expect(app.claim(WALLET)).rejects.toThrow('D1 down');
    expect(app.raw.prepare('SELECT COUNT(*) AS n FROM daily_marks').get()).toEqual({ n: 0 });
    app.deps.store.reserve = reserve;
    expect((await app.claim(WALLET)).status).toBe(200);
  });

  it('refuses a recipient the resolver turns into something that is not an address', async () => {
    const app = setup();
    await app.signIn('github');
    app.deps.payout.resolve = async () => 'not-an-address' as Address;
    expect((await app.claim('whale.eth')).status).toBe(400);
    expect(app.sent).toEqual([]);
  });

  it('refuses the zero address', async () => {
    const app = setup();
    await app.signIn('github');
    const zero = await app.claim(`0x${'0'.repeat(40)}`);
    expect(zero.status).toBe(400);
    expect(app.sent).toEqual([]);
  });

  it('looks up a recipient name only within the ENS check budget, and only with mainnet set up', async () => {
    const app = setup({ env: { ENS_DAILY_CHECKS: '0' } });
    await app.signIn('github');
    const busy = await app.claim('whale.eth');
    expect(busy.status).toBe(429);
    expect(await busy.json()).toEqual({ error: 'name_lookup_busy' });
    expect(app.resolved).toEqual([]);
    expect((await app.claim(WALLET)).status).toBe(200);

    const noMainnet = setup({ env: { MAINNET_RPC_URL: undefined } });
    await noMainnet.signIn('github');
    expect((await noMainnet.claim('whale.eth')).status).toBe(400);
    expect(noMainnet.resolved).toEqual([]);
  });
});

describe('an empty faucet', () => {
  /** A chain reader whose balance the test sets, in wei. */
  function chainWith(balance: { wei: bigint }) {
    return fakeChain({ balanceWei: async () => balance.wei });
  }

  it('pauses sign-in, so no X lookup is billed, until the wallet is topped up', async () => {
    const balance = { wei: 0n };
    const app = setup({ ensOwner: owner.address, chain: chainWith(balance) });
    const back = await app.signIn('x');
    expect(back.searchParams.get('auth')).toBe('empty');
    expect(app.xLookups()).toBe(0);
    expect(app.logs).toContain('faucet_empty');
    const challenge = await app.postJson('/api/auth/ens/challenge', { name: 'whale.eth', address: owner.address });
    expect(challenge.status).toBe(503);
    expect(await challenge.json()).toEqual({ error: 'faucet_empty' });

    // A top-up shows once the shared balance read comes round again.
    balance.wei = 5n * 10n ** 18n;
    app.advance(300);
    expect((await app.signIn('x')).searchParams.get('auth')).toBe('ok');
    expect((await app.claim(WALLET)).status).toBe(200);
  });

  it('refuses a claim when the wallet ran dry after sign-in, and uses nothing up', async () => {
    const balance = { wei: 3n * 10n ** 18n };
    const app = setup({ chain: chainWith(balance) });
    expect((await app.signIn('github')).searchParams.get('auth')).toBe('ok');
    // One 2.5 ETH drop is left, with nothing over for gas.
    balance.wei = 25n * 10n ** 17n;
    app.advance(300);
    const refused = await app.claim(WALLET);
    expect(refused.status).toBe(503);
    expect(await refused.json()).toEqual({ error: 'faucet_empty' });
    expect(app.sent).toEqual([]);
    expect(app.raw.prepare('SELECT COUNT(*) AS n FROM claims').get()).toEqual({ n: 0 });
    expect(app.raw.prepare('SELECT COUNT(*) AS n FROM daily_marks').get()).toEqual({ n: 0 });
  });
});

describe('who can claim', () => {
  const BLOCKING = { BLOCKED_ASNS: '14061, 16509', BLOCK_TOR: 'true' };

  it('turns away cloud hosts, VPN networks and Tor before any lookup', async () => {
    const app = setup({ ensOwner: owner.address, env: BLOCKING });
    await app.signIn('github');
    app.state.cf = { asn: 14061, country: 'US' };
    const start = await app.request('/api/auth/x/start');
    expect(new URL(start.headers.get('Location')!).searchParams.get('auth')).toBe('network');
    expect(app.xLookups()).toBe(0);
    const challenge = await app.postJson('/api/auth/ens/challenge', { name: 'whale.eth', address: owner.address });
    expect(challenge.status).toBe(403);
    // A session opened from another network can't be used from this one.
    const claim = await app.claim(WALLET);
    expect(claim.status).toBe(403);
    expect(await claim.json()).toEqual({ error: 'network_blocked' });
    app.state.cf = { asn: 7922, country: 'T1' };
    expect((await app.claim(WALLET)).status).toBe(403);
    // A home connection is fine. The network number is never stored or logged.
    app.state.cf = { asn: 7922, country: 'US' };
    expect((await app.claim(WALLET)).status).toBe(200);
    expect(app.logs).toContain('network_blocked');
    expect(JSON.stringify(app.raw.prepare('SELECT * FROM daily_marks').all())).not.toMatch(/7922|14061/);
  });

  it('refuses GitHub and X accounts younger than the minimum age', async () => {
    const app = setup({ env: { MIN_ACCOUNT_AGE_DAYS: '30' } });
    app.state.createdAt = new Date((1_800_000_000 - 29 * 86_400) * 1000).toISOString();
    expect((await app.signIn('github')).searchParams.get('auth')).toBe('too-new');
    expect(app.jar.has('__Host-cwf_session')).toBe(false);
    // An account whose age X leaves out counts as too new.
    app.state.createdAt = undefined;
    expect((await app.signIn('x')).searchParams.get('auth')).toBe('too-new');
    expect(app.logs).toContain('account_too_new');
    app.state.createdAt = new Date((1_800_000_000 - 31 * 86_400) * 1000).toISOString();
    expect((await app.signIn('x')).searchParams.get('auth')).toBe('ok');
    // The age rides on the same X lookup: one billed read per sign-in.
    expect(app.xLookups()).toBe(2);
  });

  it('pauses claims clearly while the human check is asked for but not set up', async () => {
    const app = setup({ env: { REQUIRE_TURNSTILE: 'true' } });
    const status = await (await app.request('/api/status')).json();
    expect(status).toMatchObject({ humanCheck: 'missing', turnstileSiteKey: null });
    await app.signIn('github');
    const claim = await app.claim(WALLET);
    expect(claim.status).toBe(503);
    expect(await claim.json()).toEqual({ error: 'human_check_not_set_up' });
    expect(app.logs).toContain('human_check_missing');
    expect(app.sent).toEqual([]);
  });

  it('checks the Turnstile token with Cloudflare, for this site and the claim action', async () => {
    const app = setup({
      env: { REQUIRE_TURNSTILE: 'true', TURNSTILE_SITE_KEY: 'site-key', TURNSTILE_SECRET_KEY: 'turnstile-secret' },
    });
    const status = await (await app.request('/api/status')).json();
    expect(status).toMatchObject({ humanCheck: 'on', turnstileSiteKey: 'site-key' });
    await app.signIn('github');
    const send = (token?: string) => app.postJson('/api/claim', { recipient: WALLET, turnstileToken: token });

    expect(await (await send()).json()).toEqual({ error: 'human_check_failed' });
    expect(await (await send('robot')).json()).toEqual({ error: 'human_check_failed' });
    app.state.siteverify = { status: 200, hostname: 'evil.example', action: 'claim' };
    expect((await send('human-token')).status).toBe(403);
    app.state.siteverify = { status: 503, hostname: 'faucet.example.com', action: 'claim' };
    const down = await send('human-token');
    expect(down.status).toBe(502);
    expect(await down.json()).toEqual({ error: 'human_check_unavailable' });
    expect(app.resolved).toEqual([]);

    app.state.siteverify = { status: 200, hostname: 'faucet.example.com', action: 'claim' };
    expect((await send('human-token')).status).toBe(200);
    // Only the secret and the token go to Cloudflare, not the visitor's IP.
    const body = new URLSearchParams(app.siteverifyBodies.at(-1));
    expect([...body.keys()].sort()).toEqual(['response', 'secret']);
    expect(app.siteverifyBodies.join(' ')).not.toContain(IP);
  });

  it('pays only wallets that hold the minimum on mainnet, within the daily read budget', async () => {
    const app = setup({ env: { MIN_MAINNET_BALANCE_ETH: '0.001' } });
    await app.signIn('github');
    app.state.mainnetWei = 10n ** 15n - 1n;
    const poor = await app.claim(WALLET);
    expect(poor.status).toBe(403);
    expect(await poor.json()).toEqual({ error: 'wallet_needs_mainnet_eth', minMainnetEth: 0.001 });
    expect(app.raw.prepare('SELECT COUNT(*) AS n FROM daily_marks').get()).toEqual({ n: 0 });
    expect(app.raw.prepare('SELECT COUNT(*) AS n FROM claims').get()).toEqual({ n: 0 });

    app.state.mainnetWei = 'throws';
    const down = await app.claim(WALLET);
    expect(down.status).toBe(502);
    expect(await down.json()).toEqual({ error: 'wallet_check_unavailable' });
    expect(app.logs).not.toContain(WALLET);

    app.state.mainnetWei = 10n ** 15n;
    expect((await app.claim(WALLET)).status).toBe(200);
    expect(app.mainnetReads).toHaveLength(3);

    const noBudget = setup({ env: { MIN_MAINNET_BALANCE_ETH: '0.001', WALLET_DAILY_CHECKS: '0' } });
    await noBudget.signIn('github');
    expect(await (await noBudget.claim(WALLET)).json()).toEqual({ error: 'wallet_check_busy' });

    // Its own budget: ENS sign-in traffic using up the ENS checks can't stop claims.
    const ensSpent = setup({ env: { MIN_MAINNET_BALANCE_ETH: '0.001', ENS_DAILY_CHECKS: '0' } });
    await ensSpent.signIn('github');
    expect((await ensSpent.claim(WALLET)).status).toBe(200);
    const counts = ensSpent.raw.prepare("SELECT bucket FROM daily_counts WHERE bucket = 'wallet_checks'").all();
    expect(counts).toHaveLength(1);

    const noMainnet = setup({ env: { MIN_MAINNET_BALANCE_ETH: '0.001', MAINNET_RPC_URL: undefined } });
    await noMainnet.signIn('github');
    const off = await noMainnet.claim(WALLET);
    expect(off.status).toBe(503);
    expect(noMainnet.sent).toEqual([]);
  });
});

describe('drain hardening', () => {
  const HUMAN = { REQUIRE_TURNSTILE: 'true', TURNSTILE_SITE_KEY: 'site-key', TURNSTILE_SECRET_KEY: 'turnstile-secret' };

  it('needs a passed human check before an X sign-in costs a lookup', async () => {
    const app = setup({ env: HUMAN });
    app.state.siteverify = { status: 200, hostname: 'faucet.example.com', action: 'signin' };
    const noToken = await app.request('/api/auth/x/start');
    expect(new URL(noToken.headers.get('Location')!).searchParams.get('auth')).toBe('human');
    // A claim's token is for another action and doesn't open a sign-in.
    app.state.siteverify = { status: 200, hostname: 'faucet.example.com', action: 'claim' };
    const wrong = await app.request('/api/auth/x/start?human=human-token');
    expect(new URL(wrong.headers.get('Location')!).searchParams.get('auth')).toBe('human');
    app.state.siteverify = { status: 503, hostname: 'faucet.example.com', action: 'signin' };
    const down = await app.request('/api/auth/x/start?human=human-token');
    expect(new URL(down.headers.get('Location')!).searchParams.get('auth')).toBe('busy');
    expect(app.xLookups()).toBe(0);

    app.state.siteverify = { status: 200, hostname: 'faucet.example.com', action: 'signin' };
    const start = await app.request('/api/auth/x/start?human=human-token');
    expect(new URL(start.headers.get('Location')!).host).toBe('x.com');
    // GitHub sign-in costs nothing per try, so it doesn't ask.
    expect((await app.signIn('github')).searchParams.get('auth')).toBe('ok');
  });

  it('needs a passed human check before an ENS challenge reads mainnet', async () => {
    const app = setup({ ensOwner: owner.address, env: HUMAN });
    app.state.siteverify = { status: 200, hostname: 'faucet.example.com', action: 'signin' };
    const challenge = (token?: string) =>
      app.postJson('/api/auth/ens/challenge', { name: 'whale.eth', address: owner.address, turnstileToken: token });
    const refused = await challenge();
    expect(refused.status).toBe(403);
    expect(await refused.json()).toEqual({ error: 'human_check_failed' });
    expect(app.raw.prepare('SELECT COUNT(*) AS n FROM daily_counts').get()).toEqual({ n: 0 });
    expect((await challenge('human-token')).status).toBe(200);

    const unset = setup({ ensOwner: owner.address, env: { REQUIRE_TURNSTILE: 'true' } });
    const off = await unset.postJson('/api/auth/ens/challenge', { name: 'whale.eth', address: owner.address });
    expect(await off.json()).toEqual({ error: 'human_check_not_set_up' });
  });

  it('stops every sign-in and payout while FAUCET_PAUSED is on', async () => {
    const app = setup({ ensOwner: owner.address });
    await app.signIn('github');
    app.env.FAUCET_PAUSED = 'true';
    expect(await (await app.request('/api/status')).json()).toMatchObject({ paused: true });
    const claim = await app.claim(WALLET);
    expect(claim.status).toBe(503);
    expect(await claim.json()).toEqual({ error: 'faucet_paused' });
    expect((await app.signIn('x')).searchParams.get('auth')).toBe('paused');
    expect(app.xLookups()).toBe(0);
    const challenge = await app.postJson('/api/auth/ens/challenge', { name: 'whale.eth', address: owner.address });
    expect(await challenge.json()).toEqual({ error: 'faucet_paused' });
    expect(app.logs).toContain('faucet_paused');
    expect(app.sent).toEqual([]);
    // Switched off again, the open session can claim.
    app.env.FAUCET_PAUSED = 'false';
    expect((await app.claim(WALLET)).status).toBe(200);
  });

  for (const [reason, error, status] of [
    ['gas_too_high', 'recipient_needs_too_much_gas', 400],
    ['fees_too_high', 'network_fees_high', 503],
  ] as const) {
    it(`gives the claim back when a payout would cost too much (${reason})`, async () => {
      const app = setup({ payout: reason });
      await app.signIn('github');
      const refused = await app.claim(WALLET);
      expect(refused.status).toBe(status);
      expect(await refused.json()).toEqual({ error });
      expect(app.raw.prepare('SELECT COUNT(*) AS n FROM claims').get()).toEqual({ n: 0 });
      expect(app.raw.prepare('SELECT COUNT(*) AS n FROM daily_marks').get()).toEqual({ n: 0 });
      expect(app.jar.has(CLAIMED)).toBe(false);
      app.state.payout = 'sent';
      expect((await app.claim(WALLET)).status).toBe(200);
    });
  }
});

describe('sign-out', () => {
  it('needs the site origin, like every POST', async () => {
    const app = setup();
    await app.signIn('github');
    expect((await app.postJson('/api/sign-out', {}, 'https://evil.example')).status).toBe(403);
    expect(app.jar.has('__Host-cwf_session')).toBe(true);
    expect((await app.postJson('/api/sign-out', {})).status).toBe(200);
    expect(app.jar.has('__Host-cwf_session')).toBe(false);
  });
});

const owner = privateKeyToAccount(generatePrivateKey());

async function ensSignIn(app: ReturnType<typeof setup>, name = 'whale.eth', signer = owner) {
  const challenge = await app.postJson('/api/auth/ens/challenge', { name, address: signer.address });
  if (challenge.status !== 200) return challenge;
  const { message } = await challenge.json();
  const signature = await signer.signMessage({ message });
  return app.postJson('/api/auth/ens/verify', { signature });
}

describe('ENS sign-in', () => {
  it('lets the owner of a .eth name sign and claim to a different address', async () => {
    const app = setup({ ensOwner: owner.address });
    const verified = await ensSignIn(app);
    expect(verified.status).toBe(200);
    expect(await verified.json()).toEqual({ ok: true, provider: 'ens' });
    expect((await app.claim(WALLET)).status).toBe(200);
    expect(app.sent[0].to).toBe(WALLET);

    const again = await ensSignIn(app);
    expect(again.status).toBe(429);
  });

  it('refuses subnames, unregistered names and wallets that do not own the name', async () => {
    expect((await ensSignIn(setup({ ensOwner: owner.address }), 'pod.whale.eth')).status).toBe(400);
    expect((await ensSignIn(setup({ ensOwner: null }))).status).toBe(400);
    const someoneElse = privateKeyToAccount(generatePrivateKey());
    expect((await ensSignIn(setup({ ensOwner: owner.address }), 'whale.eth', someoneElse)).status).toBe(403);
  });

  it('refuses a signature from another key', async () => {
    const app = setup({ ensOwner: owner.address });
    const challenge = await app.postJson('/api/auth/ens/challenge', { name: 'whale.eth', address: owner.address });
    const { message } = await challenge.json();
    const forged = await privateKeyToAccount(generatePrivateKey()).signMessage({ message });
    expect((await app.postJson('/api/auth/ens/verify', { signature: forged })).status).toBe(401);
    expect((await app.claim(WALLET)).status).toBe(401);
  });

  it('takes each signing request once, so a copied cookie and signature can\'t be replayed', async () => {
    const app = setup({ ensOwner: owner.address });
    const challenge = await app.postJson('/api/auth/ens/challenge', { name: 'whale.eth', address: owner.address });
    const { message } = await challenge.json();
    const copy = app.jar.get('__Host-cwf_ens')!;
    const signature = await owner.signMessage({ message });
    expect((await app.postJson('/api/auth/ens/verify', { signature })).status).toBe(200);
    app.jar.delete('__Host-cwf_session');
    app.jar.set('__Host-cwf_ens', copy);
    const replay = await app.postJson('/api/auth/ens/verify', { signature });
    expect(replay.status).toBe(400);
    expect(await replay.json()).toEqual({ error: 'ens_challenge_expired' });
    expect(app.logs).toContain('ens_replay');
    expect(app.jar.has('__Host-cwf_session')).toBe(false);
  });
});

describe('one ENS claim a day per signing wallet', () => {
  const other = privateKeyToAccount(generatePrivateKey());
  const tableCount = (app: ReturnType<typeof setup>, table: string) =>
    app.raw.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get()?.n;

  it('refuses a second name from the same wallet once it has signed, and says when it can claim', async () => {
    const app = setup({ ensOwner: owner.address });
    expect((await ensSignIn(app, 'whale.eth')).status).toBe(200);
    expect((await app.claim(WALLET)).status).toBe(200);
    app.jar.clear();

    // The challenge step takes anyone's address, so it gives nothing away.
    const challenge = await app.postJson('/api/auth/ens/challenge', { name: 'orca.eth', address: owner.address });
    expect(challenge.status).toBe(200);
    const second = await ensSignIn(app, 'orca.eth');
    expect(second.status).toBe(429);
    expect(await second.json()).toEqual({ error: 'ens_signer_cooldown', nextClaimAt: 1_800_000_000 + 86_400 });
    expect(app.logs).toContain('ens_signer_cooldown');
    expect(app.jar.has('__Host-cwf_session')).toBe(false);

    // The window rolls: 24 hours after the claim, any of its names can claim.
    app.advance(86_399);
    expect((await ensSignIn(app, 'orca.eth')).status).toBe(429);
    app.advance(1);
    expect((await ensSignIn(app, 'orca.eth')).status).toBe(200);
    expect((await app.claim(WALLET)).status).toBe(200);
  });

  it('still allows one claim a day per name, and one each for names in separate wallets', async () => {
    const app = setup({ ensOwner: { 'whale.eth': owner.address, 'orca.eth': other.address } });
    expect((await ensSignIn(app, 'whale.eth')).status).toBe(200);
    expect((await app.claim(WALLET)).status).toBe(200);
    app.jar.clear();
    expect(await (await ensSignIn(app, 'whale.eth')).json()).toMatchObject({ error: 'cooldown' });
    expect((await ensSignIn(app, 'orca.eth', other)).status).toBe(200);
    expect((await app.claim(WALLET_2)).status).toBe(200);
  });

  it('refuses a name that moved to another wallet after it claimed', async () => {
    const names: Record<string, Address> = { 'whale.eth': owner.address };
    const app = setup({ ensOwner: names });
    await ensSignIn(app, 'whale.eth');
    expect((await app.claim(WALLET)).status).toBe(200);
    app.jar.clear();
    names['whale.eth'] = other.address;
    expect(await (await ensSignIn(app, 'whale.eth', other)).json()).toMatchObject({ error: 'cooldown' });
  });

  it('pays one of two names in one wallet that claim at the same moment, and gives the other back', async () => {
    const app = setup({ ensOwner: owner.address });
    await ensSignIn(app, 'whale.eth');
    const first = app.jar.get('__Host-cwf_session')!;
    await ensSignIn(app, 'orca.eth');
    const second = app.jar.get('__Host-cwf_session')!;
    app.jar.clear();
    // Both past the early check, so only the atomic hold stands in the way.
    app.deps.store.lastSignerClaim = async () => null;
    // The jar is read before the first await, so each request keeps its own session.
    app.jar.set('__Host-cwf_session', first);
    const one = app.claim(WALLET);
    app.jar.set('__Host-cwf_session', second);
    const two = app.claim(WALLET_2);
    const answers = await Promise.all([one, two]);
    expect(answers.map(answer => answer.status).sort()).toEqual([200, 429]);
    const refused = answers.find(answer => answer.status === 429)!;
    expect((await refused.json()).error).toBe('ens_signer_cooldown');
    expect(app.sent).toHaveLength(1);
    // The loser's name, wallet mark and ENS share all went back.
    expect(tableCount(app, 'claims')).toBe(1);
    expect(tableCount(app, 'signer_claims')).toBe(1);
    expect(app.raw.prepare("SELECT count FROM daily_counts WHERE bucket = 'ens_claims'").get()).toEqual({ count: 1 });
    // One wallet mark and the two used signing requests.
    expect(tableCount(app, 'daily_marks')).toBe(3);
  });

  it('checks an open session again at claim time', async () => {
    const app = setup({ ensOwner: owner.address });
    await ensSignIn(app, 'whale.eth');
    const waiting = app.jar.get('__Host-cwf_session')!;
    await ensSignIn(app, 'orca.eth');
    expect((await app.claim(WALLET)).status).toBe(200);
    app.jar.clear();
    app.jar.set('__Host-cwf_session', waiting);
    const refused = await app.claim(WALLET_2);
    expect(refused.status).toBe(429);
    expect(await refused.json()).toEqual({ error: 'ens_signer_cooldown', nextClaimAt: 1_800_000_000 + 86_400 });
    // Turned away before the recipient is looked up.
    expect(app.resolved).toEqual([WALLET]);
  });

  it('gives the wallet back when the payout was not sent, and keeps it when it may have gone out', async () => {
    const app = setup({ ensOwner: owner.address, payout: 'not_sent' });
    await ensSignIn(app, 'whale.eth');
    expect((await app.claim(WALLET)).status).toBe(502);
    expect(tableCount(app, 'signer_claims')).toBe(0);
    app.state.payout = 'unknown';
    expect((await ensSignIn(app, 'orca.eth')).status).toBe(200);
    expect((await app.claim(WALLET)).status).toBe(502);
    expect(tableCount(app, 'signer_claims')).toBe(1);
    app.jar.clear();
    expect((await ensSignIn(app, 'whale.eth')).status).toBe(429);
  });

  it('still takes an ENS session opened before the update, without the wallet check', async () => {
    const app = setup({ ensOwner: owner.address });
    await ensSignIn(app);
    const { sf, ...older } = JSON.parse(
      Buffer.from(app.jar.get('__Host-cwf_session')!.split('.')[0], 'base64url').toString('utf8')
    );
    expect(sf).toMatch(/^[0-9a-f]{64}$/);
    app.jar.set('__Host-cwf_session', await signToken({ ...older, sf: 7 }, 'session-secret'));
    expect((await app.claim(WALLET)).status).toBe(401);
    app.jar.set('__Host-cwf_session', await signToken(older, 'session-secret'));
    expect((await app.claim(WALLET)).status).toBe(200);
    expect(tableCount(app, 'signer_claims')).toBe(0);
  });

  it("keeps a hash that can't be matched to the wallet that got the ETH, even when it's the same wallet", async () => {
    const app = setup({ ensOwner: owner.address });
    await ensSignIn(app);
    const session = Buffer.from(app.jar.get('__Host-cwf_session')!.split('.')[0], 'base64url').toString('utf8');
    expect(Object.keys(JSON.parse(session)).sort()).toEqual(['exp', 'fp', 'provider', 'sf']);
    // Claiming to the very wallet that signed.
    expect((await app.claim(owner.address)).status).toBe(200);
    const signers = app.raw.prepare('SELECT * FROM signer_claims').all();
    expect(signers).toEqual([{ fingerprint: expect.stringMatching(/^[0-9a-f]{64}$/), claimed_at: 1_800_000_000 }]);
    const marks = app.raw.prepare('SELECT * FROM daily_marks').all();
    expect(marks.map(row => row.mark)).not.toContain(signers[0].fingerprint);
    for (const mark of marks) expect(Object.keys(mark).sort()).toEqual(['day', 'mark']);
    expect(app.raw.prepare('SELECT fingerprint FROM claims').all()).not.toContainEqual({
      fingerprint: signers[0].fingerprint,
    });
    expect(`${session}${JSON.stringify([signers, marks])}`.toLowerCase()).not.toContain(owner.address.toLowerCase());
  });
});

describe('limits from the security review', () => {
  it('limits sign-in requests per visitor, keyed by a hash and never the IP', async () => {
    const limiter = fakeLimiter(2);
    const app = setup({ env: { AUTH_RATE_LIMITER: limiter } });
    // A start and a callback make two requests.
    expect((await app.signIn('github')).searchParams.get('auth')).toBe('ok');
    const start = await app.request('/api/auth/x/start');
    expect(start.status).toBe(302);
    const back = new URL(start.headers.get('Location')!);
    expect(back.origin).toBe(SITE);
    expect(back.searchParams.get('auth')).toBe('busy');
    expect(app.logs).toContain('rate_limited');
    expect(app.jar.has('__Host-cwf_oauth')).toBe(false);
    expect(app.xLookups()).toBe(0);
    expect(limiter.keys.length).toBeGreaterThan(0);
    for (const key of limiter.keys) expect(key).not.toContain(IP);
  });

  it('counts an IPv6 visitor by its /64, which one host controls', () => {
    expect(rateLimitSubject('203.0.113.7')).toBe('203.0.113.7');
    expect(rateLimitSubject('2001:db8:85a3:0042:1000:8a2e:370:7334')).toBe('2001:db8:85a3:42::/64');
    expect(rateLimitSubject('2001:DB8:85a3:42::1')).toBe('2001:db8:85a3:42::/64');
    expect(rateLimitSubject('2001:db8::7')).toBe('2001:db8:0:0::/64');
    expect(rateLimitSubject('::1')).toBe('0:0:0:0::/64');
    expect(rateLimitSubject('::ffff:203.0.113.7')).toBe('::ffff:203.0.113.7');
    // The daily shares count an IPv6 /48 as one visitor.
    expect(dailyVisitorSubject('203.0.113.7')).toBe('203.0.113.7');
    expect(dailyVisitorSubject('2001:db8:85a3:42::1')).toBe('2001:db8:85a3::/48');
    expect(dailyVisitorSubject('2001:db8::7')).toBe('2001:db8:0::/48');
  });

  it('limits claims too, so a saved session cookie can\'t be replayed fast', async () => {
    const app = setup({ env: { AUTH_RATE_LIMITER: fakeLimiter(2) } });
    await app.signIn('github');
    const limited = await app.claim(WALLET);
    expect(limited.status).toBe(429);
    expect(await limited.json()).toEqual({ error: 'rate_limited' });
    expect(app.sent).toEqual([]);
  });

  it('checks the cooldown before resolving the recipient', async () => {
    const app = setup();
    await app.signIn('github');
    const session = app.jar.get('__Host-cwf_session')!;
    expect((await app.claim(WALLET)).status).toBe(200);
    app.jar.set('__Host-cwf_session', session);
    app.jar.delete(CLAIMED);
    const again = await app.claim('whale.eth');
    expect(again.status).toBe(429);
    expect((await again.json()).error).toBe('cooldown');
    expect(app.resolved).toEqual([WALLET]);
  });

  it('limits the ENS steps too', async () => {
    const app = setup({ ensOwner: owner.address, env: { AUTH_RATE_LIMITER: fakeLimiter(0) } });
    const limited = await app.postJson('/api/auth/ens/challenge', { name: 'whale.eth', address: owner.address });
    expect(limited.status).toBe(429);
    expect(await limited.json()).toEqual({ error: 'rate_limited' });
  });

  it('caps billed X lookups per day, before the lookup is made', async () => {
    const app = setup({ env: { X_DAILY_LOOKUPS: '1' } });
    expect((await app.signIn('x')).searchParams.get('auth')).toBe('ok');
    expect(app.xLookups()).toBe(1);
    // Another visitor, so the per-visitor limit isn't what stops it.
    app.state.ip = '198.51.100.9';
    const limited = await app.signIn('x');
    expect(limited.searchParams.get('auth')).toBe('limit');
    expect(limited.searchParams.get('provider')).toBe('x');
    expect(app.xLookups()).toBe(1);
    expect(app.logs).toContain('x_budget');
    // GitHub isn't billed, so it isn't counted.
    expect((await app.signIn('github')).searchParams.get('auth')).toBe('ok');
    // A new UTC day starts a new budget.
    app.advance(86_400);
    expect((await app.signIn('x')).searchParams.get('auth')).toBe('ok');
    expect(app.xLookups()).toBe(2);
  });

  it("doesn't count made-up codes against the X budget, since X doesn't bill them", async () => {
    const app = setup({ env: { X_DAILY_LOOKUPS: '1' } });
    for (let i = 0; i < 3; i++) {
      const start = await app.request('/api/auth/x/start');
      const state = new URL(start.headers.get('Location')!).searchParams.get('state')!;
      const back = await app.request(`/api/auth/x/callback?code=made-up&state=${state}`);
      expect(new URL(back.headers.get('Location')!).searchParams.get('auth')).toBe('error');
    }
    expect((await app.signIn('x')).searchParams.get('auth')).toBe('ok');
  });

  it('switches a way in off for the day when its limit is set to 0', async () => {
    const app = setup({ ensOwner: owner.address, env: { ENS_DAILY_CAP_ETH: '0', X_DAILY_LOOKUPS: '0' } });
    expect((await app.signIn('x')).searchParams.get('auth')).toBe('limit');
    const challenge = await app.postJson('/api/auth/ens/challenge', { name: 'whale.eth', address: owner.address });
    expect(challenge.status).toBe(429);
  });

  it('stops one visitor from using up the X budget, and gives the others theirs', async () => {
    const app = setup({ env: { X_LOOKUPS_PER_VISITOR: '2' } });
    expect((await app.signIn('x')).searchParams.get('auth')).toBe('ok');
    expect((await app.signIn('x')).searchParams.get('auth')).toBe('ok');
    const third = await app.signIn('x');
    expect(third.searchParams.get('auth')).toBe('limit');
    expect(app.xLookups()).toBe(2);
    expect(app.logs).toContain('visitor_limit');
    // The day's total only counts what was really looked up.
    expect(app.raw.prepare("SELECT count FROM daily_counts WHERE bucket = 'x_lookups'").get()).toEqual({ count: 2 });
    // Other IPv6 /64s in the same /48 are the same visitor.
    app.state.ip = '2001:db8:1:2::1';
    expect((await app.signIn('x')).searchParams.get('auth')).toBe('ok');
    app.state.ip = '2001:db8:1:ffff::1';
    expect((await app.signIn('x')).searchParams.get('auth')).toBe('ok');
    expect((await app.signIn('x')).searchParams.get('auth')).toBe('limit');
    // Someone else still gets in.
    app.state.ip = '198.51.100.9';
    expect((await app.signIn('x')).searchParams.get('auth')).toBe('ok');
    // And the next day the first visitor does too.
    app.state.ip = IP;
    app.advance(86_400);
    expect((await app.signIn('x')).searchParams.get('auth')).toBe('ok');
    // Under a new hash, so one day's counts can't be linked to the next.
    const days = app.raw.prepare('SELECT DISTINCT day FROM visitor_counts').all();
    expect(days).toHaveLength(2);
    const sameHashBothDays = app.raw
      .prepare('SELECT visitor FROM visitor_counts GROUP BY visitor HAVING COUNT(DISTINCT day) > 1')
      .all();
    expect(sameHashBothDays).toEqual([]);
  });

  it("doesn't count the visitor when the day's total is spent", async () => {
    const app = setup({ env: { X_DAILY_LOOKUPS: '1', X_LOOKUPS_PER_VISITOR: '1' } });
    app.state.ip = '198.51.100.9';
    expect((await app.signIn('x')).searchParams.get('auth')).toBe('ok');
    app.state.ip = IP;
    expect((await app.signIn('x')).searchParams.get('auth')).toBe('limit');
    expect(app.raw.prepare('SELECT SUM(count) AS n FROM visitor_counts').get()).toEqual({ n: 1 });
  });

  it('stops one visitor from using up the ENS check budget', async () => {
    const app = setup({ ensOwner: owner.address, env: { ENS_CHECKS_PER_VISITOR: '2' } });
    // A sign-in takes two checks: the challenge and the verify.
    expect((await ensSignIn(app, 'whale.eth')).status).toBe(200);
    // With one check left, a challenge isn't started, since its verify couldn't run.
    app.state.ip = '198.51.100.20';
    const lone = await app.postJson('/api/auth/ens/challenge', { name: 'orca.eth', address: owner.address });
    expect(lone.status).toBe(200);
    expect((await app.postJson('/api/auth/ens/challenge', { name: 'orca.eth', address: owner.address })).status).toBe(429);
    app.state.ip = IP;
    const next = await app.postJson('/api/auth/ens/challenge', { name: 'orca.eth', address: owner.address });
    expect(next.status).toBe(429);
    expect(await next.json()).toEqual({ error: 'ens_busy' });
    expect(app.logs).toContain('visitor_limit');
    app.state.ip = '198.51.100.9';
    expect((await ensSignIn(app, 'orca.eth')).status).toBe(200);
  });

  it('caps ENS mainnet checks per day', async () => {
    const app = setup({ ensOwner: owner.address, env: { ENS_DAILY_CHECKS: '1' } });
    const verify = await ensSignIn(app);
    expect(verify.status).toBe(429);
    expect(await verify.json()).toEqual({ error: 'ens_busy' });
    expect(app.logs).toContain('ens_budget');
  });

  it('gives ENS sign-ins a smaller daily share, and says so before anyone signs', async () => {
    const app = setup({ ensOwner: owner.address, env: { ENS_DAILY_CAP_ETH: '2.5' } });
    expect((await ensSignIn(app, 'whale.eth')).status).toBe(200);
    expect((await app.claim(WALLET)).status).toBe(200);
    app.jar.delete(CLAIMED);
    const next = await app.postJson('/api/auth/ens/challenge', { name: 'orca.eth', address: owner.address });
    expect(next.status).toBe(429);
    expect(await next.json()).toEqual({ error: 'ens_daily_cap' });
    // GitHub and X still claim from the main cap.
    app.jar.delete(CLAIMED);
    await app.signIn('github');
    app.state.ip = '198.51.100.9';
    expect((await app.claim(WALLET_2)).status).toBe(200);
  });

  it('holds the ENS share even when two ENS sessions were open at once', async () => {
    // Two wallets, since one wallet gets one ENS claim a day anyway.
    const someoneElse = privateKeyToAccount(generatePrivateKey());
    const app = setup({
      ensOwner: { 'whale.eth': owner.address, 'orca.eth': someoneElse.address },
      env: { ENS_DAILY_CAP_ETH: '2.5' },
    });
    expect((await ensSignIn(app, 'whale.eth')).status).toBe(200);
    const first = app.jar.get('__Host-cwf_session')!;
    expect((await ensSignIn(app, 'orca.eth', someoneElse)).status).toBe(200);
    expect((await app.claim(WALLET)).status).toBe(200);
    app.jar.set('__Host-cwf_session', first);
    app.jar.delete(CLAIMED);
    const capped = await app.claim(WALLET);
    expect(capped.status).toBe(429);
    expect(await capped.json()).toEqual({ error: 'ens_daily_cap' });
    // The refused claim is given back, so only one claim is recorded.
    expect(app.raw.prepare('SELECT COUNT(*) AS n FROM claims').get()).toEqual({ n: 1 });
    expect(app.sent).toHaveLength(1);
  });

  it('gives the ENS share back when an ENS payout was not sent', async () => {
    const app = setup({ ensOwner: owner.address, payout: 'not_sent', env: { ENS_DAILY_CAP_ETH: '2.5' } });
    expect((await ensSignIn(app)).status).toBe(200);
    expect((await app.claim(WALLET)).status).toBe(502);
    app.state.payout = 'sent';
    expect((await app.claim(WALLET)).status).toBe(200);
  });
});

/** A chain reader that answers from fixed values and counts its reads. */
function fakeChain(overrides: Partial<ChainReader> = {}): ChainReader & { reads: number } {
  const chain = {
    reads: 0,
    faucetAddress: (): Address | null => '0x00000000000000000000000000000000000Fa0cE' as Address,
    async balanceWei() {
      chain.reads++;
      return 48_500_000_000_000_000_000n;
    },
    async recentPayouts() {
      return [{ hash: TX, to: WALLET as Address, amountEth: 2.5, timestamp: 1_799_999_000, status: 'confirmed' as const }];
    },
  };
  return Object.assign(chain, overrides);
}

/** An in-memory stand-in for caches.default. */
function fakeCache(): CacheLike & { keys: string[] } {
  const stored = new Map<string, Response>();
  return {
    keys: [...stored.keys()],
    async match(request) {
      return stored.get(request.url)?.clone();
    },
    async put(request, response) {
      stored.set(request.url, response);
      this.keys.push(request.url);
    },
    async delete(request) {
      return stored.delete(request.url);
    },
  };
}

describe('public stats', () => {
  it('shows the balance, what was claimed, what is left and the recent payouts', async () => {
    const app = setup({ chain: fakeChain() });
    await app.signIn('github');
    expect((await app.claim(WALLET)).status).toBe(200);
    const response = await app.request('/api/stats');
    expect(response.status).toBe(200);
    // Someone just claimed, and Etherscan may not list that payout yet.
    expect(response.headers.get('Cache-Control')).toBe('public, max-age=30');
    app.advance(121);
    expect((await app.request('/api/stats')).headers.get('Cache-Control')).toBe('public, max-age=300');
    expect(response.headers.get('Set-Cookie')).toBeNull();
    const stats = (await response.json()) as StatsBody;
    expect(stats).toMatchObject({
      faucetAddress: '0x00000000000000000000000000000000000Fa0cE',
      balanceEth: 48.5,
      dropEth: 2.5,
      last24h: { claims: 1, claimedEth: 2.5, capEth: 250, leftEth: 247.5 },
      ensToday: { capEth: 25, leftEth: 25 },
    });
    expect(stats.daily.at(-1)?.eth).toBe(2.5);
    expect(stats.byHour.reduce((sum, cell) => sum + cell.payouts, 0)).toBe(1);
    expect(stats.recent).toHaveLength(1);
  });

  it('counts a payout in the charts only when it was sent', async () => {
    const app = setup({ payout: 'not_sent' });
    await app.signIn('github');
    await app.claim(WALLET);
    app.state.payout = 'unknown';
    await app.claim(WALLET);
    expect(app.raw.prepare('SELECT * FROM hourly_payouts').all()).toEqual([]);
  });

  it("doesn't count ETH sent round to the faucet's own wallet", async () => {
    const app = setup({ chain: fakeChain() });
    await app.signIn('github');
    expect((await app.claim('0x00000000000000000000000000000000000fa0ce')).status).toBe(200);
    expect(app.raw.prepare('SELECT * FROM hourly_payouts').all()).toEqual([]);
  });

  it('clears the cached copy after a payout, so the claimer sees it', async () => {
    const chain = fakeChain();
    const cache = fakeCache();
    const app = setup({ chain, cache });
    await app.request('/api/stats');
    await app.signIn('github');
    expect((await app.claim(WALLET)).status).toBe(200);
    const after = (await (await app.request('/api/stats')).json()) as StatsBody;
    expect(after.last24h.claims).toBe(1);
  });

  it('turns away a visitor who misses the cache too often', async () => {
    const app = setup({ chain: fakeChain(), env: { AUTH_RATE_LIMITER: fakeLimiter(0) } });
    const response = await app.request('/api/stats');
    expect(response.status).toBe(429);
    expect(app.logs).toEqual(['rate_limited']);
  });

  it('serves one cached copy at a time, whatever the query string', async () => {
    const chain = fakeChain();
    const cache = fakeCache();
    const app = setup({ chain, cache });
    expect((await app.request('/api/stats')).status).toBe(200);
    expect((await app.request('/api/stats?bust=1')).status).toBe(200);
    expect((await app.request('/api/stats?bust=2')).status).toBe(200);
    expect(chain.reads).toBe(1);
    expect(cache.keys).toEqual([`${SITE}/api/stats`]);
  });

  it('asks again soon after a passing failure, and keeps the usual 5 minutes when the key is missing', async () => {
    const keyless = createChainReader({} as Env);
    const dropped = createChainReader({ ETHERSCAN_API_KEY: 'k' } as Env, (async () => {
      throw new TypeError('connection lost');
    }) as unknown as typeof fetch);
    const cases: [ChainReader, LogEvent, number][] = [
      [dropped, 'stats_payouts_failed', 30],
      [keyless, 'stats_payouts_no_key', 300],
    ];
    for (const [reader, word, maxAge] of cases) {
      const app = setup({ chain: fakeChain({ recentPayouts: reader.recentPayouts }) });
      const response = await app.request('/api/stats');
      expect(((await response.json()) as StatsBody).recent).toBeNull();
      expect(app.logs).toEqual([word]);
      expect(response.headers.get('Cache-Control')).toBe(`public, max-age=${maxAge}`);
    }
  });

  it('still answers without a chain reader, with the balance and payouts left empty', async () => {
    const stats = (await (await setup().request('/api/stats')).json()) as StatsBody;
    expect(stats).toMatchObject({ faucetAddress: null, balanceEth: null, recent: null });
  });

  it('reads the balance over RPC once per 5 minutes for the whole site', async () => {
    const chain = fakeChain();
    const app = setup({ chain });
    for (let i = 0; i < 3; i++) {
      expect(((await (await app.request('/api/stats')).json()) as StatsBody).balanceEth).toBe(48.5);
    }
    expect(chain.reads).toBe(1);
    app.advance(300);
    await app.request('/api/stats');
    expect(chain.reads).toBe(2);
  });

  it('leaves the ENS share out when ENS sign-in is off', async () => {
    const app = setup({ env: { MAINNET_RPC_URL: undefined } });
    const stats = (await (await app.request('/api/stats')).json()) as StatsBody;
    expect(stats.ensToday).toBeNull();
  });
});

describe('funnel counts', () => {
  const blobs = (app: ReturnType<typeof setup>) => app.points.map(point => point.blobs);

  it('counts each GitHub sign-in step and a claim, with no country anywhere and no method on the claim', async () => {
    const app = setup();
    app.state.cf = { country: 'IE' };
    await app.signIn('github');
    expect((await app.claim(WALLET)).status).toBe(200);
    expect(blobs(app)).toEqual([
      ['signin_start', 'github', 'ok'],
      ['signin_finish', 'github', 'ok'],
      ['claim', '-', 'ok'],
    ]);
    expect(app.points.map(point => point.indexes)).toEqual([['signin_start'], ['signin_finish'], ['claim']]);
    expect(JSON.stringify(app.points)).not.toContain('IE');
  });

  it('counts a refused sign-in with the word the page gets', async () => {
    const app = setup({ githubPlan: 'free' });
    await app.signIn('github');
    expect(blobs(app)).toEqual([
      ['signin_start', 'github', 'ok'],
      ['signin_finish', 'github', 'not-paid'],
    ]);
  });

  it('counts a refused claim with its error word, and still sends the page the body', async () => {
    const app = setup();
    const response = await app.claim(WALLET);
    expect(response.status).toBe(401);
    expect(await response.json()).toEqual({ error: 'not_signed_in' });
    expect(blobs(app)).toEqual([['claim', '-', 'not_signed_in']]);
  });

  it('counts ENS sign-in steps', async () => {
    const app = setup({ ensOwner: owner.address });
    const challenge = await app.postJson('/api/auth/ens/challenge', { name: 'whale.eth', address: owner.address });
    const { message } = await challenge.json();
    await app.postJson('/api/auth/ens/verify', { signature: await owner.signMessage({ message }) });
    await app.postJson('/api/auth/ens/challenge', { name: 'sub.whale.eth', address: owner.address });
    expect(blobs(app)).toEqual([
      ['ens_challenge', 'ens', 'ok'],
      ['ens_verify', 'ens', 'ok'],
      ['ens_challenge', 'ens', 'not_second_level_eth'],
    ]);
  });

  it("doesn't count pages, status, stats or made-up sign-in paths", async () => {
    const app = setup();
    await app.request('/');
    await app.request('/api/status');
    await app.request('/api/stats');
    await app.request('/api/auth/ens/start');
    await app.request('/api/auth/admin/callback');
    expect(app.points).toEqual([]);
  });

  it('can count after the response is sent, through waitUntil', async () => {
    const app = setup();
    const pending: Promise<unknown>[] = [];
    app.deps.waitUntil = promise => pending.push(promise);
    const response = await app.claim(WALLET);
    expect(await response.json()).toEqual({ error: 'not_signed_in' });
    await Promise.all(pending);
    expect(blobs(app)).toEqual([['claim', '-', 'not_signed_in']]);
  });

  it('keeps working when Analytics Engine throws or is missing', async () => {
    const throwing = setup({ env: { FUNNEL: { writeDataPoint: () => { throw new Error('over limit'); } } } });
    await throwing.signIn('github');
    expect((await throwing.claim(WALLET)).status).toBe(200);
    const missing = setup({ env: { FUNNEL: undefined } });
    await missing.signIn('github');
    expect((await missing.claim(WALLET)).status).toBe(200);
  });
});

describe('privacy', () => {
  it('never stores or logs an account id, username, email, ENS name, signer, wallet or tx hash', async () => {
    const consoleSpies = (['log', 'info', 'warn', 'error', 'debug'] as const).map(level =>
      vi.spyOn(console, level).mockImplementation(() => {})
    );
    const failingChain: ChainReader = {
      faucetAddress: () => '0x00000000000000000000000000000000000Fa0cE' as Address,
      balanceWei: async () => {
        throw new Error(`rpc down for ${WALLET}`);
      },
      recentPayouts: async () => {
        throw new Error(`explorer down for ${TX}`);
      },
    };
    const app = setup({ ensOwner: owner.address, chain: failingChain });
    // Sign-ins from one connection; each claim to its own wallet, since a
    // wallet is paid once a day. Some claims come from other connections.
    await app.signIn('x');
    expect((await app.claim('whale.eth')).status).toBe(200);
    app.jar.delete(CLAIMED);
    await app.signIn('github');
    app.state.ip = '198.51.100.9';
    expect((await app.claim(WALLET)).status).toBe(200);
    app.state.ip = IP;
    app.jar.delete(CLAIMED);
    const challenge = await app.postJson('/api/auth/ens/challenge', { name: 'whale.eth', address: owner.address });
    const { message } = await challenge.json();
    await app.postJson('/api/auth/ens/verify', { signature: await owner.signMessage({ message }) });
    app.state.ip = '198.51.100.10';
    expect((await app.claim(WALLET_2)).status).toBe(200);
    // Stats with the chain failing.
    expect((await app.request(`/api/stats?wallet=${WALLET}`)).status).toBe(200);
    expect(app.logs).toEqual(expect.arrayContaining(['stats_balance_failed', 'stats_payouts_failed']));

    const rows = app.raw.prepare('SELECT * FROM claims').all();
    expect(rows).toHaveLength(3);
    const counts = app.raw.prepare('SELECT * FROM daily_counts').all();
    expect(counts.map(row => row.bucket).sort()).toEqual(['ens_checks', 'ens_claims', 'x_lookups']);
    const hourly = app.raw.prepare('SELECT * FROM hourly_payouts').all();
    expect(hourly).toEqual([{ hour: expect.any(Number), payouts: 3, eth: 7.5 }]);
    const balance = app.raw.prepare('SELECT * FROM faucet_balance').all();
    expect(balance).toEqual([{ id: 1, read_at: expect.any(Number), balance_wei: null }]);
    // The all-time totals: two sums and the hour they reach.
    const totals = app.raw.prepare('SELECT * FROM payout_totals').all();
    expect(totals).toEqual([
      { id: 1, payouts: expect.any(Number), eth: expect.any(Number), through_hour: expect.any(Number) },
    ]);
    const visitors = app.raw.prepare('SELECT * FROM visitor_counts').all();
    expect(visitors.map(row => row.bucket).sort()).toEqual(['ens_checks', 'x_lookups']);
    // One visitor, one keyed hash for the day, and never the IP itself.
    expect(new Set(visitors.map(row => row.visitor)).size).toBe(1);
    // Daily marks: 3 wallets and 1 used ENS signing request, each only a
    // keyed hash and the day: no time, account or fingerprint, and no IP.
    const marks = app.raw.prepare('SELECT * FROM daily_marks').all();
    expect(marks).toHaveLength(4);
    for (const mark of marks) expect(Object.keys(mark).sort()).toEqual(['day', 'mark']);
    const claimFingerprints = rows.map(row => row.fingerprint);
    for (const mark of marks) expect(claimFingerprints).not.toContain(mark.mark);
    // The GitHub sign-in's email: a keyed hash and a time, nothing else.
    const emailRows = app.raw.prepare('SELECT * FROM email_claims').all();
    expect(emailRows).toHaveLength(1);
    for (const row of emailRows) expect(Object.keys(row).sort()).toEqual(['claimed_at', 'fingerprint']);
    // The ENS sign-in's signing wallet: the same, and never equal to a wallet
    // mark or an account fingerprint.
    const signerRows = app.raw.prepare('SELECT * FROM signer_claims').all();
    expect(signerRows).toHaveLength(1);
    expect(Object.keys(signerRows[0]).sort()).toEqual(['claimed_at', 'fingerprint']);
    expect(marks.map(row => row.mark)).not.toContain(signerRows[0].fingerprint);
    expect(claimFingerprints).not.toContain(signerRows[0].fingerprint);
    // Funnel counts: only fixed words, never who or where.
    expect(app.points.length).toBeGreaterThan(0);
    for (const point of app.points) {
      expect(point.doubles).toEqual([1]);
      for (const blob of point.blobs ?? []) expect(blob).toMatch(/^([a-z][a-z0-9_-]*|-)$/);
    }
    const stored = JSON.stringify([rows, counts, hourly, totals, balance, visitors, marks, emailRows, signerRows, app.points]).toLowerCase();
    const logged = JSON.stringify([app.logs, consoleSpies.map(spy => spy.mock.calls)]).toLowerCase();
    for (const secret of [
      String(GITHUB_ID), X_ID, 'whalefan', 'whale.eth', owner.address, WALLET, WALLET_2, NAME_WALLET, TX,
      'provider-token', IP, '198.51.100.9', '198.51.100.10', GITHUB_EMAIL, 'bigwhale', 'gmail',
    ]) {
      expect(stored).not.toContain(secret.toLowerCase());
      expect(logged).not.toContain(secret.toLowerCase());
    }
  });

  it('never logs, stores or returns the Etherscan key, its URL or an address when the recent payouts fail', async () => {
    const consoleSpies = (['log', 'info', 'warn', 'error', 'debug'] as const).map(level =>
      vi.spyOn(console, level).mockImplementation(() => {})
    );
    const key = 'NOTAREALETHERSCANKEY';
    const answers: [LogEvent, () => Response][] = [
      ['stats_payouts_refused', () => Response.json({ status: '0', message: 'NOTOK', result: `Invalid API Key ${key}` })],
      ['stats_payouts_rate_limited', () => new Response(`${key} ${TX}`, { status: 429 })],
      ['stats_payouts_bad_body', () => new Response(`<html>${key} ${WALLET}</html>`)],
      ['stats_payouts_timeout', () => { throw new DOMException(`${key} ${WALLET}`, 'TimeoutError'); }],
      ['stats_payouts_failed', () => { throw new TypeError(`fetch failed: https://api.etherscan.io/v2/api?address=${WALLET}&apikey=${key}`); }],
    ];
    for (const [word, answer] of answers) {
      const env = { FAUCET_PRIVATE_KEY: generatePrivateKey(), SEPOLIA_RPC_URL: 'https://rpc.example', ETHERSCAN_API_KEY: key };
      const explorer = createChainReader(env as Env, (async () => answer()) as unknown as typeof fetch);
      const app = setup({ chain: { ...explorer, balanceWei: async () => 10n ** 18n } });
      const response = await app.request('/api/stats');
      const body = await response.text();
      expect(response.status).toBe(200);
      expect((JSON.parse(body) as StatsBody).recent).toBeNull();
      expect(app.logs).toEqual([word]);
      const tables = app.raw.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all();
      const stored = JSON.stringify(tables.map(({ name }) => app.raw.prepare(`SELECT * FROM "${String(name)}"`).all()));
      const logged = JSON.stringify([app.logs, consoleSpies.map(spy => spy.mock.calls)]);
      for (const secret of [key, 'api.etherscan.io', WALLET, TX]) {
        for (const text of [body, stored, logged]) expect(text.toLowerCase()).not.toContain(secret.toLowerCase());
      }
    }
  });

  it('logs only a fixed word when a payout fails', async () => {
    const app = setup({ payout: 'not_sent' });
    await app.signIn('github');
    await app.claim(WALLET);
    expect(app.logs).toEqual(['payout_failed']);
  });
});
