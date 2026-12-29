import { readFileSync } from 'node:fs';
import { getAddress, parseEther } from 'viem';
import { describe, expect, it, vi } from 'vitest';
import {
  BALANCE_MAX_AGE,
  buildStats,
  chartData,
  createChainReader,
  ETHERSCAN_API_URL,
  isPassingFailure,
  parseEtherscanPayouts,
  PAYOUTS_PAGE,
  type ChainReader,
  type StatsLimits,
} from '../src/stats';
import type { Env } from '../src/env';
import { createD1Store, utcHour } from '../src/store';
import { createTestDb } from './sqlite';

const FAUCET = getAddress('0x00000000000000000000000000000000000fa0ce');
const ALICE = getAddress('0x1111111111111111111111111111111111111111');
const hash = (byte: string) => `0x${byte.repeat(32)}`;

/** One transaction as Etherscan's `txlist` gives it: every value is a string. */
function etherscanTx(overrides: Record<string, unknown> = {}) {
  return {
    blockNumber: '12433074',
    timeStamp: String(Date.UTC(2026, 11, 12, 3) / 1000),
    hash: hash('ab'),
    from: FAUCET.toLowerCase(),
    to: ALICE.toLowerCase(),
    value: parseEther('2.5').toString(),
    isError: '0',
    txreceipt_status: '1',
    ...overrides,
  };
}

const ok = (result: unknown[]) => ({ status: '1', message: 'OK', result });
const notOk = (result: unknown) => ({ status: '0', message: 'NOTOK', result });
/** Made up, not a key that works. */
const API_KEY = 'NOTAREALETHERSCANKEY';

describe('parseEtherscanPayouts', () => {
  it('reads plain ETH sends from the faucet, newest first as given', () => {
    expect(parseEtherscanPayouts(ok([etherscanTx(), etherscanTx({ hash: hash('CD') })]), FAUCET)).toEqual([
      { hash: hash('ab'), to: ALICE, amountEth: 2.5, timestamp: Date.UTC(2026, 11, 12, 3) / 1000, status: 'confirmed' },
      { hash: hash('cd'), to: ALICE, amountEth: 2.5, timestamp: Date.UTC(2026, 11, 12, 3) / 1000, status: 'confirmed' },
    ]);
  });

  it('skips top-ups, failed sends, zero-value calls and anything malformed', () => {
    const items = [
      etherscanTx({ from: ALICE, to: FAUCET }),
      etherscanTx({ isError: '1', txreceipt_status: '0' }),
      etherscanTx({ txreceipt_status: '0' }),
      etherscanTx({ isError: undefined }),
      etherscanTx({ value: '0' }),
      etherscanTx({ value: '1e18' }),
      etherscanTx({ to: '' }),
      etherscanTx({ to: '<script>' }),
      etherscanTx({ hash: 'javascript:alert(1)' }),
      etherscanTx({ timeStamp: 'yesterday' }),
      etherscanTx({ timeStamp: undefined }),
      'junk',
      null,
    ];
    expect(parseEtherscanPayouts(ok(items), FAUCET)).toEqual([]);
  });

  it('stops at the limit, counting only payouts', () => {
    const items = Array.from({ length: 60 }, (_, i) => etherscanTx(i % 2 ? {} : { from: ALICE, to: FAUCET }));
    expect(parseEtherscanPayouts(ok(items), FAUCET, 20)).toHaveLength(20);
  });

  it("doesn't say there are no payouts when a full page holds only top-ups", () => {
    const topUps = Array.from({ length: PAYOUTS_PAGE }, () => etherscanTx({ from: ALICE, to: FAUCET }));
    expect(() => parseEtherscanPayouts(ok(topUps), FAUCET)).toThrow('stats_payouts_crowded');
    expect(parseEtherscanPayouts(ok(topUps.slice(1)), FAUCET)).toEqual([]);
  });

  it('reads a wallet with no transactions as no payouts', () => {
    expect(parseEtherscanPayouts({ status: '0', message: 'No transactions found', result: [] }, FAUCET)).toEqual([]);
  });

  it('refuses a body that is not a list of transactions', () => {
    for (const body of [null, 'text', {}, { status: '1', result: 'odd' }, notOk('Max rate limit reached')]) {
      expect(() => parseEtherscanPayouts(body, FAUCET)).toThrow();
    }
  });
});

describe('createChainReader', () => {
  const env = {
    FAUCET_PRIVATE_KEY: `0x${'11'.repeat(32)}`,
    SEPOLIA_RPC_URL: 'https://rpc.example',
    ETHERSCAN_API_KEY: ` ${API_KEY}\n`,
  } as Env;

  it('works out only the public address of the faucet key', () => {
    const address = createChainReader(env).faucetAddress();
    expect(address).toMatch(/^0x[0-9a-fA-F]{40}$/);
    expect(createChainReader({ ...env, FAUCET_PRIVATE_KEY: 'not-a-key' }).faucetAddress()).toBeNull();
  });

  it("asks Etherscan for the faucet's latest Sepolia transactions, and doesn't follow redirects", async () => {
    const fetcher = vi.fn(async (_url: string, _init: RequestInit) => Response.json(ok([etherscanTx()])));
    const reader = createChainReader(env, fetcher as unknown as typeof fetch);
    expect(await reader.recentPayouts(FAUCET, 20)).toHaveLength(1);
    expect(fetcher).toHaveBeenCalledTimes(1);
    const [sent, init] = fetcher.mock.calls[0];
    const url = new URL(sent);
    expect(`${url.origin}${url.pathname}`).toBe(ETHERSCAN_API_URL);
    expect(Object.fromEntries(url.searchParams)).toEqual({
      chainid: '11155111',
      module: 'account',
      action: 'txlist',
      address: FAUCET,
      page: '1',
      offset: '500',
      sort: 'desc',
      apikey: API_KEY,
    });
    // A redirect must not carry the key to another host.
    expect(init.redirect).toBe('manual');
  });

  it('asks nothing when no key is set', async () => {
    for (const key of [undefined, '', '  ']) {
      const fetcher = vi.fn();
      const reader = createChainReader({ ...env, ETHERSCAN_API_KEY: key }, fetcher as unknown as typeof fetch);
      await expect(reader.recentPayouts(FAUCET, 20)).rejects.toThrow('stats_payouts_no_key');
      expect(fetcher).not.toHaveBeenCalled();
    }
  });
});

describe('when Etherscan fails', () => {
  const now = Date.UTC(2026, 11, 12, 4) / 1000;
  const cases: [string, string, () => Promise<Response>][] = [
    ['a wrong key', 'stats_payouts_refused', async () => Response.json(notOk('Invalid API Key'))],
    ['too many wrong keys', 'stats_payouts_refused', async () => Response.json(notOk('Too many invalid api key attempts, please try again later'))],
    ['a chain off the plan', 'stats_payouts_refused', async () => Response.json(notOk('Free API access is not supported for this chain. Please upgrade your api plan for full chain coverage.'))],
    ['too many calls a second', 'stats_payouts_rate_limited', async () => Response.json(notOk('Max calls per sec rate limit reached (3/sec)'))],
    ['a used-up day', 'stats_payouts_daily_limit', async () => Response.json(notOk('Max daily rate limit reached. 100000 (100%) of 100000 day/limit'))],
    ['a query timeout', 'stats_payouts_failed', async () => Response.json(notOk('Query Timeout occured. Please select a smaller result dataset'))],
    ['a 403', 'stats_payouts_refused', async () => new Response(`no access for ${API_KEY}`, { status: 403 })],
    ['a 429', 'stats_payouts_rate_limited', async () => new Response('slow down', { status: 429 })],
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
        throw new TypeError(`fetch failed: ${ETHERSCAN_API_URL}?address=${FAUCET}&apikey=${API_KEY}`);
      },
    ],
  ];

  it.each(cases)('logs only a fixed word for %s, and the other stats still show', async (_name, word, answer) => {
    const env = { FAUCET_PRIVATE_KEY: `0x${'11'.repeat(32)}`, SEPOLIA_RPC_URL: 'https://rpc.example', ETHERSCAN_API_KEY: API_KEY };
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

describe('isPassingFailure', () => {
  it('holds for a busy or slow Etherscan, not for a missing key, a refused one or a used-up day', () => {
    for (const word of ['stats_payouts_rate_limited', 'stats_payouts_timeout', 'stats_payouts_failed']) {
      expect(isPassingFailure(word)).toBe(true);
    }
    for (const word of ['stats_payouts_no_key', 'stats_payouts_refused', 'stats_payouts_daily_limit', 'stats_balance_failed']) {
      expect(isPassingFailure(word)).toBe(false);
    }
  });
});

describe('Workers traces', () => {
  it("stay off in wrangler.toml: they'd record request URLs, and Etherscan's and Infura's hold keys", () => {
    const toml = readFileSync(new URL('../../wrangler.toml', import.meta.url), 'utf8');
    expect(toml).toMatch(/\[observability\.traces\]\s+enabled = false/);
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

  it('shows every claim ever paid and the ETH they got', async () => {
    const store = createD1Store(createTestDb().db);
    const later = Date.UTC(2026, 11, 29, 1) / 1000;
    await store.recordPayout(later - 60, 2.5);
    const stats = await buildStats(store, chain(), limits, later, () => {});
    expect(stats.allTime).toEqual({ claims: 47, paidEth: 110 });
  });

  it('still answers when the all-time totals fail, with a fixed word in the log', async () => {
    const { db, raw } = createTestDb();
    raw.exec('DROP TABLE payout_totals');
    const logs: string[] = [];
    const stats = await buildStats(createD1Store(db), chain(), limits, now, event => logs.push(event));
    expect(stats.allTime).toBeNull();
    expect(stats.balanceEth).toBe(48.5);
    expect(logs).toEqual(['stats_totals_failed']);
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
