import { verifyMessage, type Address } from 'viem';
import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { handle, type Deps, type LogEvent } from '../src/app';
import type { EnsVerifier } from '../src/ens';
import type { Env } from '../src/env';
import type { Payout } from '../src/payout';
import { createD1Store } from '../src/store';
import { createTestDb } from './sqlite';

const SITE = 'https://faucet.example.com';
const WALLET = '0x1234567890abcdef1234567890ABCDEF12345678';
const TX = `0x${'ab'.repeat(32)}` as const;
const GITHUB_ID = 583231;
const X_ID = '1849234';

function setup(options: {
  githubPlan?: string | null;
  xSubscription?: string;
  xLookupStatus?: number;
  ensOwner?: Address | null;
  payoutFails?: boolean;
  env?: Partial<Env>;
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
  const providerFetch = vi.fn(async (input: string | URL | Request) => {
    const url = String(input);
    if (url.includes('access_token') || url.includes('oauth2/token')) {
      return Response.json({ access_token: 'provider-token' });
    }
    if (url === 'https://api.github.com/user') {
      return Response.json({ id: GITHUB_ID, login: 'whalefan', plan: { name: options.githubPlan ?? 'pro' } });
    }
    if (url.startsWith('https://api.x.com/2/users/me')) {
      if (options.xLookupStatus) return new Response('{}', { status: options.xLookupStatus });
      return Response.json({ data: { id: X_ID, username: 'whalefan', subscription_type: options.xSubscription ?? 'Premium' } });
    }
    return new Response('nope', { status: 404 });
  }) as unknown as typeof fetch;
  const payout: Payout = {
    resolve: async recipient => (recipient.endsWith('.eth') ? (WALLET as Address) : (recipient as Address)),
    send: async (to, wei) => {
      if (options.payoutFails) throw new Error(`insufficient funds for transfer to ${to}`);
      sent.push({ to, wei });
      return TX;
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
    now: () => clock,
    log: event => logs.push(event),
  };

  /** A browser that keeps cookies between requests. */
  const jar = new Map<string, string>();
  async function request(path: string, init: RequestInit = {}) {
    const headers = new Headers(init.headers);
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

  return {
    env, raw, logs, sent, jar, request, signIn, claim, postJson,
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

  it('says plainly when X refuses the account lookup', async () => {
    const app = setup({ xLookupStatus: 403 });
    expect((await app.signIn('x')).searchParams.get('auth')).toBe('x-refused');
    expect(app.logs).toContain('x_lookup_refused');
    expect((await app.claim(WALLET)).status).not.toBe(200);
  });

  it('keeps other X lookup failures as a plain sign-in error', async () => {
    const app = setup({ xLookupStatus: 500 });
    expect((await app.signIn('x')).searchParams.get('auth')).toBe('error');
    expect(app.logs).toContain('provider_failed');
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

  it('gives the claim back when the payout fails', async () => {
    const app = setup({ payoutFails: true });
    await app.signIn('github');
    const failed = await app.claim(WALLET);
    expect(failed.status).toBe(502);
    expect(app.raw.prepare('SELECT COUNT(*) AS n FROM claims').get()).toEqual({ n: 0 });
  });

  it('stops at the daily cap', async () => {
    const app = setup({ env: { DROP_ETH: '1', DAILY_CAP_ETH: '1' } });
    await app.signIn('github');
    expect((await app.claim(WALLET)).status).toBe(200);
    await app.signIn('x');
    const capped = await app.claim(WALLET);
    expect(capped.status).toBe(429);
    expect(await capped.json()).toEqual({ error: 'daily_cap' });
  });
});

describe('ENS sign-in', () => {
  const owner = privateKeyToAccount(generatePrivateKey());

  async function ensSignIn(app: ReturnType<typeof setup>, name = 'whale.eth', signer = owner) {
    const challenge = await app.postJson('/api/auth/ens/challenge', { name, address: signer.address });
    if (challenge.status !== 200) return challenge;
    const { message } = await challenge.json();
    const signature = await signer.signMessage({ message });
    return app.postJson('/api/auth/ens/verify', { signature });
  }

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
});

describe('privacy', () => {
  it('never stores or logs an account id, username, ENS name, signer, wallet or tx hash', async () => {
    const consoleSpies = (['log', 'info', 'warn', 'error', 'debug'] as const).map(level =>
      vi.spyOn(console, level).mockImplementation(() => {})
    );
    const owner = privateKeyToAccount(generatePrivateKey());
    const app = setup({ ensOwner: owner.address });
    await app.signIn('github');
    await app.claim(WALLET);
    await app.signIn('x');
    await app.claim('whale.eth');
    const challenge = await app.postJson('/api/auth/ens/challenge', { name: 'whale.eth', address: owner.address });
    const { message } = await challenge.json();
    await app.postJson('/api/auth/ens/verify', { signature: await owner.signMessage({ message }) });
    await app.claim(WALLET);

    const rows = app.raw.prepare('SELECT * FROM claims').all();
    expect(rows).toHaveLength(3);
    const stored = JSON.stringify(rows).toLowerCase();
    const logged = JSON.stringify([app.logs, consoleSpies.map(spy => spy.mock.calls)]).toLowerCase();
    for (const secret of [
      String(GITHUB_ID), X_ID, 'whalefan', 'whale.eth', owner.address, WALLET, TX, 'provider-token',
    ]) {
      expect(stored).not.toContain(secret.toLowerCase());
      expect(logged).not.toContain(secret.toLowerCase());
    }
  });

  it('logs only a fixed word when a payout fails', async () => {
    const app = setup({ payoutFails: true });
    await app.signIn('github');
    await app.claim(WALLET);
    expect(app.logs).toEqual(['payout_failed']);
  });
});
