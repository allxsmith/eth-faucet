import { describe, expect, it } from 'vitest';
import { SITE } from '../config';
import { demoStats } from './demoStats';

describe('demoStats', () => {
  it('shows whole claims of the current payout, inside the caps', () => {
    const { dropEth, last24h, ensToday, recent, daily } = demoStats(1_800_000_000);
    expect(dropEth).toBe(SITE.dropEth);
    expect(last24h.claimedEth).toBe(last24h.claims * SITE.dropEth);
    expect(last24h.capEth).toBe(SITE.dailyCapEth);
    expect(last24h.claimedEth + last24h.leftEth).toBe(SITE.dailyCapEth);
    expect(ensToday?.capEth).toBe(SITE.ensDailyCapEth);
    expect((ensToday?.leftEth ?? 0) % SITE.dropEth).toBe(0);
    expect(recent).toHaveLength(20);
    for (const payout of recent ?? []) expect(payout.amountEth).toBe(SITE.dropEth);
    for (const day of daily) {
      expect(day.eth % SITE.dropEth).toBe(0);
      expect(day.eth).toBeLessThanOrEqual(SITE.dailyCapEth);
    }
  });
});
