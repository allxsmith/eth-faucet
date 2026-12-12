import { verifyMessage, type Address } from 'viem';
import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { dailyVisitorSubject, handle, rateLimitSubject, type CacheLike, type Deps, type LogEvent } from '../src/app';
import type { EnsVerifier } from '../src/ens';
import type { Env, RateLimitLike } from '../src/env';
import type { Payout, SendResult } from '../src/payout';
import type { ChainReader, StatsBody } from '../src/stats';
import { createD1Store } from '../src/store';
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
  ensOwner?: Address | null;
  payout?: SendResult['status'] | 'throws';
  env?: Partial<Env>;
  chain?: ChainReader;
  cache?: CacheLike;
} = {}) {
  const { db, raw } = createTestDb();
  const env: Env = {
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
  /** How the next payouts go. Tests may change it. */
  const state = { payout: options.payout ?? 'sent', ip: IP };
  const providerFetch = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input);
    if (url.includes('access_token') || url.includes('oauth2/token')) {
      // A made-up code fails the (free) token exchange.
      if (String(init?.body).includes('code=made-up')) return Response.json({ error: 'invalid_grant' }, { status: 400 });
      return Response.json({ access_token: 'provider-token' });
    }
    if (url === 'https://api.github.com/user') {
      return Response.json({ id: GITHUB_ID, login: 'whalefan', plan: { name: options.githubPlan ?? 'pro' } });
    }
    if (url.startsWith('https://api.x.com/2/users/me')) {
      return Response.json({ data: { id: X_ID, username: 'whalefan', subscription_type: options.xSubscription ?? 'Premium' } });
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
      if (state.payout === 'unknown') return { status: 'unknown' };
      sent.push({ to, wei });
      return { status: 'sent', hash: TX };
    },
  };
  const ens: EnsVerifier = {
    ownerOf: async () => (options.ensOwner === undefined ? null : options.ensOwner),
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
    const response = await handle(new Request(`${SITE}${path}`, { ...init, headers }), env, deps);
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
    env, raw, deps, logs, sent, resolved, jar, state, request, signIn, claim, postJson, xLookups,
    advance: (seconds: number) => (clock += seconds * 1000),
  };
}

afterEach(() => vi.restoreAllMocks());

describe('GitHub and X sign-in', () => {
  it('lets a GitHub Pro account claim 1 ETH once, then refuses for 24 hours', async () => {
    const app = setup();
    const back = await app.signIn('github');
    expect(back.searchParams.get('auth')).toBe('ok');
    expect(back.hash).toBe('#claim');

    const status = await (await app.request('/api/status')).json();
    expect(status.signedIn.provider).toBe('github');
    expect(status.dropEth).toBe(1);

    const first = await app.claim(WALLET);
    expect(first.status).toBe(200);
    expect(await first.json()).toEqual({ txHash: TX, amountEth: 1 });
    expect(app.sent).toEqual([{ to: WALLET, wei: 10n ** 18n }]);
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
      // The wallet and connection marks stay too, as does the browser's.
      expect(app.raw.prepare('SELECT COUNT(*) AS n FROM daily_marks').get()).toEqual({ n: 2 });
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

  it('pays one claim a day per connection, counting an IPv6 /48 as one', async () => {
    const app = setup();
    await app.signIn('github');
    expect((await app.claim(WALLET)).status).toBe(200);
    app.jar.delete(CLAIMED);
    await app.signIn('x');
    const again = await app.claim(WALLET_2);
    expect(again.status).toBe(429);
    expect(await again.json()).toEqual({ error: 'ip_cooldown' });
    // The wallet mark it took on the way is handed back.
    app.state.ip = '198.51.100.9';
    expect((await app.claim(WALLET_2)).status).toBe(200);

    app.advance(86_400);
    app.state.ip = '2001:db8:1:2::1';
    await app.signIn('github');
    expect((await app.claim(WALLET)).status).toBe(200);
    app.state.ip = '2001:db8:1:ffff::9';
    app.jar.delete(CLAIMED);
    await app.signIn('x');
    expect(await (await app.claim(WALLET_2)).json()).toEqual({ error: 'ip_cooldown' });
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
    const balance = { wei: 2n * 10n ** 18n };
    const app = setup({ chain: chainWith(balance) });
    expect((await app.signIn('github')).searchParams.get('auth')).toBe('ok');
    balance.wei = 10n ** 17n;
    app.advance(300);
    const refused = await app.claim(WALLET);
    expect(refused.status).toBe(503);
    expect(await refused.json()).toEqual({ error: 'faucet_empty' });
    expect(app.sent).toEqual([]);
    expect(app.raw.prepare('SELECT COUNT(*) AS n FROM claims').get()).toEqual({ n: 0 });
    expect(app.raw.prepare('SELECT COUNT(*) AS n FROM daily_marks').get()).toEqual({ n: 0 });
  });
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
    const app = setup({ ensOwner: owner.address, env: { ENS_DAILY_CAP_ETH: '1' } });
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
    const app = setup({ ensOwner: owner.address, env: { ENS_DAILY_CAP_ETH: '1' } });
    expect((await ensSignIn(app, 'whale.eth')).status).toBe(200);
    const first = app.jar.get('__Host-cwf_session')!;
    expect((await ensSignIn(app, 'orca.eth')).status).toBe(200);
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
    const app = setup({ ensOwner: owner.address, payout: 'not_sent', env: { ENS_DAILY_CAP_ETH: '1' } });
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
      return [{ hash: TX, to: WALLET as Address, amountEth: 1, timestamp: 1_799_999_000, status: 'confirmed' as const }];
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
    expect(response.headers.get('Cache-Control')).toBe('public, max-age=300');
    expect(response.headers.get('Set-Cookie')).toBeNull();
    const stats = (await response.json()) as StatsBody;
    expect(stats).toMatchObject({
      faucetAddress: '0x00000000000000000000000000000000000Fa0cE',
      balanceEth: 48.5,
      dropEth: 1,
      last24h: { claims: 1, claimedEth: 1, capEth: 250, leftEth: 249 },
      ensToday: { capEth: 25, leftEth: 25 },
    });
    expect(stats.daily.at(-1)?.eth).toBe(1);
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

describe('privacy', () => {
  it('never stores or logs an account id, username, ENS name, signer, wallet or tx hash', async () => {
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
    // Sign-ins from one connection; each claim from its own connection and
    // to its own wallet, since a wallet or connection is paid once a day.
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
    expect(hourly).toEqual([{ hour: expect.any(Number), payouts: 3, eth: 3 }]);
    const balance = app.raw.prepare('SELECT * FROM faucet_balance').all();
    expect(balance).toEqual([{ id: 1, read_at: expect.any(Number), balance_wei: null }]);
    const visitors = app.raw.prepare('SELECT * FROM visitor_counts').all();
    expect(visitors.map(row => row.bucket).sort()).toEqual(['ens_checks', 'x_lookups']);
    // One visitor, one keyed hash for the day, and never the IP itself.
    expect(new Set(visitors.map(row => row.visitor)).size).toBe(1);
    // Daily marks: 3 wallets, 3 connections and 1 used ENS signing request,
    // each only a keyed hash and the day: no time, account or fingerprint.
    const marks = app.raw.prepare('SELECT * FROM daily_marks').all();
    expect(marks).toHaveLength(7);
    for (const mark of marks) expect(Object.keys(mark).sort()).toEqual(['day', 'mark']);
    const claimFingerprints = rows.map(row => row.fingerprint);
    for (const mark of marks) expect(claimFingerprints).not.toContain(mark.mark);
    const stored = JSON.stringify([rows, counts, hourly, balance, visitors, marks]).toLowerCase();
    const logged = JSON.stringify([app.logs, consoleSpies.map(spy => spy.mock.calls)]).toLowerCase();
    for (const secret of [
      String(GITHUB_ID), X_ID, 'whalefan', 'whale.eth', owner.address, WALLET, WALLET_2, NAME_WALLET, TX,
      'provider-token', IP, '198.51.100.9', '198.51.100.10',
    ]) {
      expect(stored).not.toContain(secret.toLowerCase());
      expect(logged).not.toContain(secret.toLowerCase());
    }
  });

  it('logs only a fixed word when a payout fails', async () => {
    const app = setup({ payout: 'not_sent' });
    await app.signIn('github');
    await app.claim(WALLET);
    expect(app.logs).toEqual(['payout_failed']);
  });
});
