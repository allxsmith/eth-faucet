import { describe, expect, it, vi } from 'vitest';
import type { Env } from '../src/env';
import {
  accountTooNew,
  blockedAsns,
  faucetPaused,
  fromBlockedNetwork,
  humanCheck,
  minMainnetBalanceEth,
  turnstileState,
  verifyTurnstile,
} from '../src/guards';

const env = { SITE_URL: 'https://faucet.example.com' } as Env;

function withCf(cf?: { asn?: number; country?: string }): Request {
  const request = new Request('https://faucet.example.com/api/claim');
  if (cf) Object.defineProperty(request, 'cf', { value: cf });
  return request;
}

describe('fromBlockedNetwork', () => {
  it('reads the list and Tor setting, and lets everyone in when they are unset', () => {
    const blocking = { ...env, BLOCKED_ASNS: ' 14061,16509, nope,', BLOCK_TOR: 'true' } as Env;
    expect([...blockedAsns(blocking)]).toEqual([14061, 16509]);
    expect(fromBlockedNetwork(withCf({ asn: 16509, country: 'US' }), blocking)).toBe(true);
    expect(fromBlockedNetwork(withCf({ asn: 7922, country: 'T1' }), blocking)).toBe(true);
    expect(fromBlockedNetwork(withCf({ asn: 7922, country: 'US' }), blocking)).toBe(false);
    expect(fromBlockedNetwork(withCf(), blocking)).toBe(false);
    expect(fromBlockedNetwork(withCf({ asn: 16509, country: 'T1' }), env)).toBe(false);
  });
});

describe('accountTooNew', () => {
  it('is off by default and counts an unknown age as too new when on', () => {
    expect(accountTooNew(null, env, 1_000_000)).toBe(false);
    const on = { ...env, MIN_ACCOUNT_AGE_DAYS: '30' } as Env;
    expect(accountTooNew(null, on, 10_000_000)).toBe(true);
    expect(accountTooNew(10_000_000 - 30 * 86_400 + 1, on, 10_000_000)).toBe(true);
    expect(accountTooNew(10_000_000 - 30 * 86_400, on, 10_000_000)).toBe(false);
  });
});

describe('settings', () => {
  it('reads the mainnet minimum and the Turnstile state', () => {
    expect(minMainnetBalanceEth(env)).toBe(0);
    expect(minMainnetBalanceEth({ ...env, MIN_MAINNET_BALANCE_ETH: '0.001' } as Env)).toBe(0.001);
    expect(turnstileState(env)).toBe('off');
    expect(turnstileState({ ...env, REQUIRE_TURNSTILE: 'true' } as Env)).toBe('missing');
    expect(turnstileState({ ...env, REQUIRE_TURNSTILE: 'true', TURNSTILE_SITE_KEY: 'k' } as Env)).toBe('missing');
    expect(
      turnstileState({ ...env, REQUIRE_TURNSTILE: 'true', TURNSTILE_SITE_KEY: 'k', TURNSTILE_SECRET_KEY: 's' } as Env)
    ).toBe('on');
  });
});

describe('verifyTurnstile', () => {
  const on = { ...env, TURNSTILE_SECRET_KEY: 'secret' } as Env;

  it('passes only a good token for this site and the claim action', async () => {
    const answer = (body: object) => vi.fn(async () => Response.json(body)) as unknown as typeof fetch;
    const good = { success: true, hostname: 'faucet.example.com', action: 'claim' };
    expect(await verifyTurnstile('t', on, answer(good))).toBe('ok');
    expect(await verifyTurnstile('t', on, answer({ ...good, success: false }))).toBe('failed');
    expect(await verifyTurnstile('t', on, answer({ ...good, hostname: 'other.example' }))).toBe('failed');
    expect(await verifyTurnstile('t', on, answer({ ...good, action: 'login' }))).toBe('failed');
  });

  it('says unavailable when Cloudflare does not answer', async () => {
    const thrown = vi.fn(async () => {
      throw new Error('timeout');
    }) as unknown as typeof fetch;
    expect(await verifyTurnstile('t', on, thrown)).toBe('unavailable');
    const down = vi.fn(async () => new Response('down', { status: 500 })) as unknown as typeof fetch;
    expect(await verifyTurnstile('t', on, down)).toBe('unavailable');
  });
});

describe('humanCheck', () => {
  const on = {
    ...env,
    REQUIRE_TURNSTILE: 'true',
    TURNSTILE_SITE_KEY: 'k',
    TURNSTILE_SECRET_KEY: 'secret',
  } as Env;
  const answer = (action: string) =>
    vi.fn(async () => Response.json({ success: true, hostname: 'faucet.example.com', action })) as unknown as typeof fetch;

  it('passes when off, refuses when a key is missing, and checks the action', async () => {
    const never = vi.fn() as unknown as typeof fetch;
    expect(await humanCheck(undefined, env, never, 'signin')).toBe('ok');
    expect(await humanCheck('t', { ...env, REQUIRE_TURNSTILE: 'true' } as Env, never, 'signin')).toBe('missing');
    expect(await humanCheck(undefined, on, never, 'signin')).toBe('failed');
    expect(await humanCheck('x'.repeat(3000), on, never, 'signin')).toBe('failed');
    expect(never).not.toHaveBeenCalled();
    expect(await humanCheck('t', on, answer('signin'), 'signin')).toBe('ok');
    expect(await humanCheck('t', on, answer('claim'), 'signin')).toBe('failed');
  });
});

describe('faucetPaused', () => {
  it('is on only for "true"', () => {
    expect(faucetPaused(env)).toBe(false);
    expect(faucetPaused({ ...env, FAUCET_PAUSED: 'false' } as Env)).toBe(false);
    expect(faucetPaused({ ...env, FAUCET_PAUSED: 'true' } as Env)).toBe(true);
  });
});
