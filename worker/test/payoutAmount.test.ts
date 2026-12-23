import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { limits } from '../src/app';
import type { Env } from '../src/env';
import { ethToWei } from '../src/payout';
import { createD1Store } from '../src/store';
import { createTestDb } from './sqlite';

// The payout is 2.5 ETH, not a whole number. These hold the places that
// state it together, and the sums that would break if one rounded it.
const root = fileURLToPath(new URL('../../', import.meta.url));
const read = (path: string) => readFileSync(`${root}${path}`, 'utf8');
const toml = read('wrangler.toml');
const setting = (name: string) => new RegExp(`^${name} = "([^"]*)"`, 'm').exec(toml)?.[1];
const deployed = {
  DROP_ETH: setting('DROP_ETH'),
  DAILY_CAP_ETH: setting('DAILY_CAP_ETH'),
  ENS_DAILY_CAP_ETH: setting('ENS_DAILY_CAP_ETH'),
} as Env;

describe('the payout amount', () => {
  it('is 2.5 ETH in the worker, its default and the site', () => {
    expect(limits(deployed).dropEth).toBe(2.5);
    expect(limits({} as Env).dropEth).toBe(2.5);
    // src/config.ts is read as text: it uses Vite's import.meta.env, which the worker build doesn't have.
    expect(/^\s*dropEth: ([\d.]+),/m.exec(read('src/config.ts'))?.[1]).toBe('2.5');
  });

  it('is the amount the link previews and the README promise', () => {
    const promise = `${setting('DROP_ETH')} ETH every 24 hours`;
    // Once in og:description and once in twitter:description.
    expect(read('index.html').split(`Sepolia testnet ETH: ${promise}`)).toHaveLength(3);
    expect(read('design/social-card.svg')).toContain(`>${promise}`);
    expect(read('README.md')).toContain(`claim ${setting('DROP_ETH')} Sepolia ETH a day`);
  });

  it('turns into exact wei', () => {
    expect(ethToWei(limits(deployed).dropEth)).toBe(2_500_000_000_000_000_000n);
  });

  it('divides the caps into whole claims: 100 a day, 10 of them for ENS', () => {
    expect(limits(deployed)).toMatchObject({ dailyCapEth: 250, maxClaims: 100, ensMaxClaims: 10 });
  });

  it('adds up in D1 without rounding', async () => {
    const store = createD1Store(createTestDb().db);
    const hour = 500_000;
    for (let i = 0; i < 3; i++) await store.recordPayout(hour * 3600 + i, limits(deployed).dropEth);
    expect(await store.payoutsSince(hour)).toEqual([{ hour, payouts: 3, eth: 7.5 }]);
  });
});
