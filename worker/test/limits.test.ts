import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { limits } from '../src/app';
import type { Env } from '../src/env';

const root = fileURLToPath(new URL('../../', import.meta.url));
const toml = readFileSync(`${root}wrangler.toml`, 'utf8');
const setting = (name: string) => Number(new RegExp(`^${name} = "([^"]*)"`, 'm').exec(toml)?.[1]);

describe('daily caps', () => {
  it('ration 39,697 Sepolia ETH over about 18 months: 72 ETH a day, 7 of it for ENS', () => {
    expect(setting('DROP_ETH')).toBe(1);
    expect(setting('DAILY_CAP_ETH')).toBe(72);
    expect(setting('ENS_DAILY_CAP_ETH')).toBe(7);
    expect(Math.floor(39_697 / setting('DAILY_CAP_ETH'))).toBeGreaterThanOrEqual(548);
  });

  it('reads the caps from wrangler.toml', () => {
    const configured = limits({
      DROP_ETH: '1',
      DAILY_CAP_ETH: String(setting('DAILY_CAP_ETH')),
      ENS_DAILY_CAP_ETH: String(setting('ENS_DAILY_CAP_ETH')),
    } as Env);
    expect(configured).toMatchObject({ dailyCapEth: 72, maxClaims: 72, ensMaxClaims: 7 });
  });

  it('falls back to the same caps when the settings are missing', () => {
    expect(limits({} as Env)).toMatchObject({ dailyCapEth: 72, maxClaims: 72, ensMaxClaims: 7 });
  });
});
