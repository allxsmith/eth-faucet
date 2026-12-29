import { afterEach, describe, expect, it, vi } from 'vitest';
import { createHttpFaucet, FaucetError } from './faucet';

afterEach(() => vi.unstubAllGlobals());

describe('createHttpFaucet', () => {
  it('signs the challenge with the browser wallet for ENS sign-in', async () => {
    const calls: { url: string; body: unknown }[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, init: RequestInit) => {
        calls.push({ url, body: JSON.parse(String(init.body)) });
        return Response.json(url.endsWith('/challenge') ? { message: 'hi' } : { ok: true });
      })
    );
    const request = vi.fn(async ({ method }: { method: string }) =>
      method === 'eth_requestAccounts' ? ['0xabc'] : '0xsig'
    );
    await createHttpFaucet('/api/', () => ({ request })).signInWithEns('whale.eth');
    expect(calls).toEqual([
      { url: '/api/auth/ens/challenge', body: { name: 'whale.eth', address: '0xabc' } },
      { url: '/api/auth/ens/verify', body: { signature: '0xsig' } },
    ]);
    expect(request).toHaveBeenCalledWith({ method: 'personal_sign', params: ['0x6869', '0xabc'] });
  });

  it('sends the sign-in human check token with the ENS challenge', async () => {
    const bodies: unknown[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, init: RequestInit) => {
        bodies.push(JSON.parse(String(init.body)));
        return Response.json(url.endsWith('/challenge') ? { message: 'hi' } : { ok: true });
      })
    );
    const request = vi.fn(async ({ method }: { method: string }) =>
      method === 'eth_requestAccounts' ? ['0xabc'] : '0xsig'
    );
    await createHttpFaucet('/api', () => ({ request })).signInWithEns('whale.eth', 'human-token');
    expect(bodies[0]).toEqual({ name: 'whale.eth', address: '0xabc', turnstileToken: 'human-token' });
  });

  it('says a wallet is needed when there is none', async () => {
    await expect(createHttpFaucet('/api', () => undefined).signInWithEns('whale.eth')).rejects.toThrow(
      /needs a browser wallet/
    );
  });

  it('turns server error codes into sentences', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => Response.json({ error: 'daily_cap' }, { status: 429 })));
    const error = await createHttpFaucet('/api').claim('0x1').catch(e => e);
    expect(error).toBeInstanceOf(FaucetError);
    expect(error.code).toBe('daily_cap');
    expect(error.message).toMatch(/daily limit/);
  });

  it('explains the limits added for the security review', async () => {
    const codes = {
      ens_daily_cap: /ENS sign-ins have used their share/,
      ens_busy: /GitHub Pro and X Premium still work/,
      rate_limited: /wait a minute/,
      payout_unconfirmed: /claim stays used so nobody is paid twice/,
      faucet_empty: /out of Sepolia ETH right now/,
      wallet_cooldown: /one payout per day/,
      browser_cooldown: /This browser already claimed/,
      email_cooldown: /same email already claimed.*one claim a day/,
      ens_signer_cooldown: /wallet you signed with already claimed.*however many names/,
      name_lookup_busy: /paste the 0x address/,
      bad_recipient: /looked up on Ethereum mainnet/,
      network_blocked: /VPNs, Tor and cloud servers/,
      human_check_failed: /human check didn.t pass/,
      human_check_unavailable: /human check couldn.t be confirmed/,
      human_check_not_set_up: /human check is being set up/,
      wallet_needs_mainnet_eth: /a little ETH on Ethereum mainnet/,
      wallet_check_unavailable: /mainnet balance couldn.t be checked/,
      wallet_check_busy: /wallet checks are used up/,
      faucet_paused: /paused for maintenance/,
      recipient_needs_too_much_gas: /regular wallet address/,
      network_fees_high: /fees are unusually high/,
    };
    for (const [code, text] of Object.entries(codes)) {
      vi.stubGlobal('fetch', vi.fn(async () => Response.json({ error: code }, { status: 429 })));
      const error = await createHttpFaucet('/api').claim('0x1').catch(e => e);
      expect(error.code).toBe(code);
      expect(error.message).toMatch(text);
    }
  });

  it('says when another account with the same email can claim again', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => Response.json({ error: 'email_cooldown', nextClaimAt: 1_800_086_400 }, { status: 429 }))
    );
    const error = await createHttpFaucet('/api').claim('0x1').catch(e => e);
    expect(error.code).toBe('email_cooldown');
    expect(error.nextClaimAt).toBe(1_800_086_400);
    expect(error.message).toMatch(/same email already claimed, through GitHub or X\. It can claim again after/);
  });

  it('says when a wallet that claimed with another ENS name can claim again', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) =>
        url.endsWith('/challenge')
          ? Response.json({ message: 'hi' })
          : Response.json({ error: 'ens_signer_cooldown', nextClaimAt: 1_800_086_400 }, { status: 429 })
      )
    );
    const request = vi.fn(async ({ method }: { method: string }) =>
      method === 'eth_requestAccounts' ? ['0xabc'] : '0xsig'
    );
    const error = await createHttpFaucet('/api', () => ({ request })).signInWithEns('orca.eth').catch(e => e);
    expect(error.code).toBe('ens_signer_cooldown');
    expect(error.nextClaimAt).toBe(1_800_086_400);
    expect(error.message).toMatch(/wallet you signed with already claimed.*It can claim again after/);
  });

  it('sends the human check token with the claim, and keeps the cooldown time', async () => {
    const calls: unknown[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (_url: string, init: RequestInit) => {
        calls.push(JSON.parse(String(init.body)));
        return Response.json({ error: 'browser_cooldown', nextClaimAt: 1_800_086_400 }, { status: 429 });
      })
    );
    const error = await createHttpFaucet('/api').claim('0x1', 'token-1').catch(e => e);
    expect(calls).toEqual([{ recipient: '0x1', turnstileToken: 'token-1' }]);
    expect(error.nextClaimAt).toBe(1_800_086_400);
  });

  it('names the mainnet balance a wallet needs', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => Response.json({ error: 'wallet_needs_mainnet_eth', minMainnetEth: 0.001 }, { status: 403 }))
    );
    const error = await createHttpFaucet('/api').claim('0x1').catch(e => e);
    expect(error.message).toMatch(/at least 0\.001 ETH on Ethereum mainnet/);
  });

  it('passes on the Turnstile site key and the pause switch from the status', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => Response.json({ providers: ['github'], signedIn: null, turnstileSiteKey: '0xsite' }))
    );
    await expect(createHttpFaucet('/api').status()).resolves.toEqual({
      providers: ['github'],
      signedIn: null,
      turnstileSiteKey: '0xsite',
      paused: false,
    });
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => Response.json({ providers: ['github'], signedIn: null, turnstileSiteKey: null, paused: true }))
    );
    await expect(createHttpFaucet('/api').status()).resolves.toMatchObject({ paused: true });
  });

  it('reads the live numbers, and fails cleanly on a bad answer', async () => {
    const good = { updatedAt: 1, daily: [], byHour: [], last24h: { claims: 0 }, recent: null };
    vi.stubGlobal('fetch', vi.fn(async () => Response.json(good)));
    // An answer cached before the all-time numbers shipped has none.
    await expect(createHttpFaucet('/api').stats()).resolves.toEqual({ ...good, allTime: null });
    expect(fetch).toHaveBeenCalledWith('/api/stats', { cache: 'no-store' });

    const withTotals = { ...good, allTime: { claims: 48, paidEth: 112.5 } };
    vi.stubGlobal('fetch', vi.fn(async () => Response.json(withTotals)));
    await expect(createHttpFaucet('/api').stats()).resolves.toEqual(withTotals);

    vi.stubGlobal('fetch', vi.fn(async () => Response.json({ error: 'stats_unavailable' }, { status: 503 })));
    await expect(createHttpFaucet('/api').stats()).rejects.toThrow(/couldn.t load/);
    vi.stubGlobal('fetch', vi.fn(async () => new Response('<html>', { status: 200 })));
    await expect(createHttpFaucet('/api').stats()).rejects.toThrow(/couldn.t load/);
  });
});
