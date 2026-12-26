import { getAddress, parseEther } from 'viem';
import { describe, expect, it, vi } from 'vitest';
import {
  BALANCE_MAX_AGE,
  buildStats,
  chartData,
  createChainReader,
  KEYED_BLOCKSCOUT_API_URL,
  KEYLESS_BLOCKSCOUT_API_URL,
  parseBlockscoutPayouts,
  type ChainReader,
  type StatsLimits,
} from '../src/stats';
import type { Env } from '../src/env';
import { createD1Store, utcHour } from '../src/store';
import { createTestDb } from './sqlite';

const FAUCET = getAddress('0x00000000000000000000000000000000000fa0ce');
const ALICE = getAddress('0x1111111111111111111111111111111111111111');
const hash = (byte: string) => `0x${byte.repeat(32)}`;

function blockscoutTx(overrides: Record<string, unknown> = {}) {
  return {
    hash: hash('ab'),
    from: { hash: FAUCET.toLowerCase() },
    to: { hash: ALICE.toLowerCase() },
    value: parseEther('1').toString(),
    timestamp: '2026-12-12T03:00:00.000000Z',
    status: 'ok',
    result: 'success',
    ...overrides,
  };
}

const NOW = Date.UTC(2026, 11, 12, 4) / 1000;
/** Made up: the shape of a Blockscout key, not one that works. */
const API_KEY = 'proapi_not-a-real-key';

describe('parseBlockscoutPayouts', () => {
  it('reads plain ETH sends from the faucet, newest first as given', () => {
    const payouts = parseBlockscoutPayouts(
      {
        items: [
          blockscoutTx(),
          blockscoutTx({ hash: hash('CD'), status: null, result: 'pending' }),
          blockscoutTx({ hash: hash('ef'), status: null, result: 'pending', timestamp: null }),
        ],
      },
      FAUCET,
      NOW
    );
    expect(payouts).toEqual([
      { hash: hash('ab'), to: ALICE, amountEth: 1, timestamp: Date.UTC(2026, 11, 12, 3) / 1000, status: 'confirmed' },
      { hash: hash('cd'), to: ALICE, amountEth: 1, timestamp: Date.UTC(2026, 11, 12, 3) / 1000, status: 'pending' },
      // Not mined yet, so it has no time: listed as pending now.
      { hash: hash('ef'), to: ALICE, amountEth: 1, timestamp: NOW, status: 'pending' },
    ]);
  });

  it('skips failed sends, zero-value calls, other senders and anything malformed', () => {
    const items = [
      blockscoutTx({ status: 'error', result: 'out of gas' }),
      blockscoutTx({ value: '0' }),
      blockscoutTx({ from: { hash: ALICE } }),
      blockscoutTx({ to: null }),
      blockscoutTx({ to: { hash: '<script>' } }),
      blockscoutTx({ hash: 'javascript:alert(1)' }),
      blockscoutTx({ value: '1e18' }),
      blockscoutTx({ timestamp: null }),
      'junk',
      null,
    ];
    expect(parseBlockscoutPayouts({ items }, FAUCET, NOW)).toEqual([]);
  });

  it('stops at the limit', () => {
    const items = Array.from({ length: 30 }, () => blockscoutTx());
    expect(parseBlockscoutPayouts({ items }, FAUCET, NOW, 20)).toHaveLength(20);
  });

  it('refuses a body that is not a list of transactions', () => {
    expect(() => parseBlockscoutPayouts({ message: 'rate limited' }, FAUCET, NOW)).toThrow();
    expect(() => parseBlockscoutPayouts(null, FAUCET, NOW)).toThrow();
  });
});

describe('createChainReader', () => {
  const env = {
    FAUCET_PRIVATE_KEY: `0x${'11'.repeat(32)}`,
    SEPOLIA_RPC_URL: 'https://rpc.example',
    BLOCKSCOUT_API_URL: 'https://explorer.example/api/v2/',
  } as Env;

  it('works out only the public address of the faucet key', () => {
    const address = createChainReader(env).faucetAddress();
    expect(address).toMatch(/^0x[0-9a-fA-F]{40}$/);
    expect(createChainReader({ ...env, FAUCET_PRIVATE_KEY: 'not-a-key' }).faucetAddress()).toBeNull();
  });

  it('asks the explorer for sends from the faucet address, and fails on a bad answer', async () => {
    const fetcher = vi.fn(async () => Response.json({ items: [blockscoutTx()] }));
    const reader = createChainReader(env, fetcher as unknown as typeof fetch);
    expect(await reader.recentPayouts(FAUCET, 20, NOW)).toHaveLength(1);
    expect(String((fetcher.mock.calls[0] as unknown[])[0])).toBe(
      `https://explorer.example/api/v2/addresses/${FAUCET}/transactions?filter=from`
    );
    const down = createChainReader(env, (async () => new Response('busy', { status: 429 })) as unknown as typeof fetch);
    await expect(down.recentPayouts(FAUCET, 20, NOW)).rejects.toThrow();
  });

  /** Reads the payouts once and gives back the URL and request that went out. */
  async function requestSent(overrides: Partial<Env>) {
    const fetcher = vi.fn(async (_url: string, _init: RequestInit) => Response.json({ items: [] }));
    await createChainReader({ ...env, ...overrides }, fetcher as unknown as typeof fetch).recentPayouts(FAUCET, 20, NOW);
    const [url, init] = fetcher.mock.calls[0];
    return { url: String(url), init, authorization: new Headers(init.headers).get('Authorization') };
  }

  it('sends the Blockscout key in a header to the keyed Sepolia API, never in the URL', async () => {
    const sent = await requestSent({ BLOCKSCOUT_API_URL: undefined, BLOCKSCOUT_API_KEY: ` ${API_KEY}\n` });
    expect(sent.url).toBe(`${KEYED_BLOCKSCOUT_API_URL}/addresses/${FAUCET}/transactions?filter=from`);
    expect(sent.url).not.toContain(API_KEY);
    expect(sent.authorization).toBe(`Bearer ${API_KEY}`);
    // A redirect must not carry the key to another host.
    expect(sent.init.redirect).toBe('manual');
  });

  it('asks the public explorer without a key when none is set', async () => {
    for (const key of [undefined, '', '  ']) {
      const sent = await requestSent({ BLOCKSCOUT_API_URL: undefined, BLOCKSCOUT_API_KEY: key });
      expect(sent.url).toBe(`${KEYLESS_BLOCKSCOUT_API_URL}/addresses/${FAUCET}/transactions?filter=from`);
      expect(sent.authorization).toBeNull();
      expect(sent.init.redirect).toBe('follow');
    }
  });
});

describe('when Blockscout fails', () => {
  const now = Date.UTC(2026, 11, 12, 4) / 1000;
  const cases: [string, string, () => Promise<Response>][] = [
    ['a 403', 'stats_payouts_refused', async () => new Response(`no access for ${API_KEY}`, { status: 403 })],
    ['a 402', 'stats_payouts_refused', async () => new Response('pay up', { status: 402 })],
    ['a 404', 'stats_payouts_failed', async () => new Response('no such page', { status: 404 })],
    ['a 429', 'stats_payouts_rate_limited', async () => Response.json({ error: 'slow down' }, { status: 429 })],
    ['a 503', 'stats_payouts_failed', async () => new Response('down', { status: 503 })],
    ['a redirect', 'stats_payouts_failed', async () => new Response(null, { status: 302, headers: { Location: '/x' } })],
    ['a web page', 'stats_payouts_bad_body', async () => new Response('<html>are you human?</html>')],
    ['JSON without a list', 'stats_payouts_bad_body', async () => Response.json({ message: API_KEY })],
    [
      'a timeout',
      'stats_payouts_timeout',
      async () => {
        throw new DOMException('timed out', 'TimeoutError');
      },
    ],
    [
      'a dropped connection',
      'stats_payouts_failed',
      async () => {
        throw new TypeError(`fetch failed for ${FAUCET} with ${API_KEY}`);
      },
    ],
  ];

  it.each(cases)('logs only a fixed word for %s, and the other stats still show', async (_name, word, answer) => {
    const env = { FAUCET_PRIVATE_KEY: `0x${'11'.repeat(32)}`, SEPOLIA_RPC_URL: 'https://rpc.example', BLOCKSCOUT_API_KEY: API_KEY };
    const reader = {
      ...createChainReader(env as Env, answer as unknown as typeof fetch),
      balanceWei: async () => parseEther('48.5'),
    };
    const logs: string[] = [];
    const stats = await buildStats(
      createD1Store(createTestDb().db),
      reader,
      { dropEth: 2.5, dailyCapEth: 250, maxClaims: 100, ensMaxClaims: 10, windowSeconds: 86_400 },
      now,
      event => logs.push(event)
    );
    expect(logs).toEqual([word]);
    expect(stats.recent).toBeNull();
    expect(stats.balanceEth).toBe(48.5);
    expect(JSON.stringify(stats)).not.toContain(API_KEY);
  });
});

describe('chartData', () => {
  // Saturday 12 Dec 2026, 04:00 UTC.
  const now = Date.UTC(2026, 11, 12, 4) / 1000;

  it('fills 30 days ending today, and 168 weekday-hour cells starting Monday', () => {
    const hour = utcHour(now);
    const { daily, byHour } = chartData(
      [
        { hour: hour - 24 * 40, payouts: 9, eth: 9 }, // too old
        { hour: hour - 24, payouts: 2, eth: 2 }, // Friday 04:00
        { hour, payouts: 1, eth: 0.1 },
        { hour, payouts: 2, eth: 0.2 },
      ],
      now
    );
    expect(daily).toHaveLength(30);
    expect(daily[0].day).toBe('2026-11-13');
    expect(daily.at(-1)).toEqual({ day: '2026-12-12', eth: 0.3 });
    expect(daily.at(-2)).toEqual({ day: '2026-12-11', eth: 2 });
    expect(byHour).toHaveLength(168);
    expect(byHour[0]).toEqual({ weekday: 0, hour: 0, payouts: 0 });
    expect(byHour[4 * 24 + 4]).toEqual({ weekday: 4, hour: 4, payouts: 2 });
    expect(byHour[5 * 24 + 4]).toEqual({ weekday: 5, hour: 4, payouts: 3 });
    expect(byHour.reduce((sum, cell) => sum + cell.payouts, 0)).toBe(5);
  });
});

describe('buildStats', () => {
  const limits: StatsLimits = { dropEth: 2.5, dailyCapEth: 250, maxClaims: 100, ensMaxClaims: 10, windowSeconds: 86_400 };
  const now = Date.UTC(2026, 11, 12, 4) / 1000;
  const chain = (overrides: Partial<ChainReader> = {}): ChainReader => ({
    faucetAddress: () => FAUCET,
    balanceWei: async () => parseEther('48.5'),
    recentPayouts: async () => [],
    ...overrides,
  });

  it('counts what was claimed and what is left under both caps', async () => {
    const store = createD1Store(createTestDb().db);
    await store.reserve('a', now - 100, 86_400, 100);
    await store.reserve('b', now - 200, 86_400, 100);
    await store.take('ens_claims', Math.floor(now / 86_400), 10);
    const stats = await buildStats(store, chain(), limits, now, () => {});
    expect(stats).toMatchObject({
      updatedAt: now,
      faucetAddress: FAUCET,
      balanceEth: 48.5,
      dropEth: 2.5,
      last24h: { claims: 2, claimedEth: 5, capEth: 250, leftEth: 245 },
      ensToday: { capEth: 25, leftEth: 22.5 },
      recent: [],
    });
  });

  it("never says ENS has more left than everyone together", async () => {
    const store = createD1Store(createTestDb().db);
    for (let i = 0; i < 3; i++) await store.reserve(`fp${i}`, now - 10, 86_400, 3);
    const stats = await buildStats(store, chain(), { ...limits, dailyCapEth: 7.5, maxClaims: 3 }, now, () => {});
    expect(stats.last24h.leftEth).toBe(0);
    expect(stats.ensToday?.leftEth).toBe(0);
  });

  it('leaves the ENS share out when ENS sign-in is off', async () => {
    const stats = await buildStats(createD1Store(createTestDb().db), chain(), { ...limits, ensMaxClaims: null }, now, () => {});
    expect(stats.ensToday).toBeNull();
  });

  it('still answers when the RPC or the explorer fails, and logs fixed words', async () => {
    const logs: string[] = [];
    const stats = await buildStats(
      createD1Store(createTestDb().db),
      chain({
        balanceWei: async () => {
          throw new Error(`rpc https://sepolia.infura.io/v3/KEY failed for ${FAUCET}`);
        },
        recentPayouts: async () => {
          throw new Error('explorer down');
        },
      }),
      limits,
      now,
      event => logs.push(event)
    );
    expect(stats.balanceEth).toBeNull();
    expect(stats.recent).toBeNull();
    expect(stats.last24h.leftEth).toBe(250);
    expect(logs.sort()).toEqual(['stats_balance_failed', 'stats_payouts_failed']);
  });

  it('reads the balance once per 5 minutes for everyone, and reuses it in between', async () => {
    const store = createD1Store(createTestDb().db);
    const balanceWei = vi.fn(async () => parseEther('48.5'));
    const reader = chain({ balanceWei });
    expect((await buildStats(store, reader, limits, now, () => {})).balanceEth).toBe(48.5);
    expect((await buildStats(store, reader, limits, now + 60, () => {})).balanceEth).toBe(48.5);
    expect(balanceWei).toHaveBeenCalledTimes(1);
    // The next turn's read fails: the last balance still shows.
    balanceWei.mockRejectedValueOnce(new Error('rpc down'));
    const logs: string[] = [];
    expect((await buildStats(store, reader, limits, now + BALANCE_MAX_AGE, event => logs.push(event))).balanceEth).toBe(
      48.5
    );
    expect(logs).toEqual(['stats_balance_failed']);
    expect(balanceWei).toHaveBeenCalledTimes(2);
  });

  it('reads nothing from the chain when the faucet key is not usable', async () => {
    const balanceWei = vi.fn();
    const stats = await buildStats(
      createD1Store(createTestDb().db),
      chain({ faucetAddress: () => null, balanceWei }),
      limits,
      now,
      () => {}
    );
    expect(balanceWei).not.toHaveBeenCalled();
    expect(stats).toMatchObject({ faucetAddress: null, balanceEth: null, recent: null });
  });
});
