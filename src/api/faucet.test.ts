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
      ip_cooldown: /shared network/,
      browser_cooldown: /This browser already claimed/,
      name_lookup_busy: /paste the 0x address/,
      bad_recipient: /looked up on Ethereum mainnet/,
    };
    for (const [code, text] of Object.entries(codes)) {
      vi.stubGlobal('fetch', vi.fn(async () => Response.json({ error: code }, { status: 429 })));
      const error = await createHttpFaucet('/api').claim('0x1').catch(e => e);
      expect(error.code).toBe(code);
      expect(error.message).toMatch(text);
    }
  });

  it('reads the live numbers, and fails cleanly on a bad answer', async () => {
    const good = { updatedAt: 1, daily: [], byHour: [], last24h: { claims: 0 }, recent: null };
    vi.stubGlobal('fetch', vi.fn(async () => Response.json(good)));
    await expect(createHttpFaucet('/api').stats()).resolves.toEqual(good);
    expect(fetch).toHaveBeenCalledWith('/api/stats', { cache: 'no-store' });

    vi.stubGlobal('fetch', vi.fn(async () => Response.json({ error: 'stats_unavailable' }, { status: 503 })));
    await expect(createHttpFaucet('/api').stats()).rejects.toThrow(/couldn.t load/);
    vi.stubGlobal('fetch', vi.fn(async () => new Response('<html>', { status: 200 })));
    await expect(createHttpFaucet('/api').stats()).rejects.toThrow(/couldn.t load/);
  });
});
