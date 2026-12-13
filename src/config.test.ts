import { describe, expect, it } from 'vitest';
import toml from '../wrangler.toml?raw';
import { SITE } from './config';
import { demoStats } from './data/demoStats';

const setting = (name: string) => Number(new RegExp(`^${name} = "([^"]*)"`, 'm').exec(toml)?.[1]);

describe('SITE limits', () => {
  it('match the worker settings in wrangler.toml', () => {
    expect(SITE.dropEth).toBe(setting('DROP_ETH'));
    expect(SITE.dailyCapEth).toBe(setting('DAILY_CAP_ETH'));
    expect(SITE.ensDailyCapEth).toBe(setting('ENS_DAILY_CAP_ETH'));
  });

  it('keep the demo numbers inside the caps', () => {
    const stats = demoStats(1_765_500_000);
    expect(stats.last24h.capEth).toBe(SITE.dailyCapEth);
    expect(stats.last24h.claimedEth + stats.last24h.leftEth).toBe(SITE.dailyCapEth);
    expect(stats.ensToday?.capEth).toBe(SITE.ensDailyCapEth);
    for (const day of stats.daily) expect(day.eth).toBeLessThanOrEqual(SITE.dailyCapEth);
  });
});
