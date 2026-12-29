/**
 * Made-up numbers for demo mode (no backend, as on PR previews) and for
 * stories. Generated from a fixed seed, so they look the same on every load.
 * The real numbers come from the worker's /api/stats.
 */
import type { FaucetStats } from '../api/faucet';
import { SITE } from '../config';

function seeded(seed: number) {
  let state = seed;
  return () => {
    state = (state * 1664525 + 1013904223) % 4294967296;
    return state / 4294967296;
  };
}

function hex(rand: () => number, length: number) {
  return Array.from({ length }, () => Math.floor(rand() * 16).toString(16)).join('');
}

/** A made-up faucet wallet for demo mode, so previews show the send-back ask. */
export const DEMO_FAUCET_ADDRESS = '0xFa0CE00000000000000000000000000000c0ffee';

/** Example stats as they would read at `now` (Unix seconds). */
export function demoStats(now: number): FaucetStats {
  const rand = seeded(20261211);
  // Whole claims, from the site's own payout and caps, so they can't drift apart.
  const maxClaims = Math.floor(SITE.dailyCapEth / SITE.dropEth);
  const claims = Math.round(maxClaims * 0.73);
  const claimedEth = claims * SITE.dropEth;
  const ensLeft = Math.round((SITE.ensDailyCapEth / SITE.dropEth) * 0.4);
  const today = Math.floor(now / 86_400);
  const daily = Array.from({ length: 30 }, (_, i) => ({
    day: new Date((today - 29 + i) * 86_400_000).toISOString().slice(0, 10),
    eth: Math.round(maxClaims * (0.48 + rand() * 0.52)) * SITE.dropEth,
  }));
  // The last 30 days and a thousand claims before them.
  const allClaims = 1_000 + daily.reduce((sum, day) => sum + day.eth, 0) / SITE.dropEth;
  const byHour = Array.from({ length: 7 * 24 }, (_, i) => ({
    weekday: Math.floor(i / 24),
    hour: i % 24,
    payouts: Math.round(rand() * 14),
  }));
  const recent = Array.from({ length: 20 }, (_, i) => ({
    hash: `0x${hex(rand, 64)}`,
    to: `0x${hex(rand, 40)}`,
    amountEth: SITE.dropEth,
    timestamp: now - (i * 7 + 1) * 60,
    status: i < 2 ? ('pending' as const) : ('confirmed' as const),
  }));
  return {
    updatedAt: now,
    // Made up, and marked "Example address" wherever the send-back ask shows it.
    faucetAddress: DEMO_FAUCET_ADDRESS,
    balanceEth: 1_250,
    dropEth: SITE.dropEth,
    allTime: { claims: allClaims, paidEth: allClaims * SITE.dropEth },
    last24h: { claims, claimedEth, capEth: SITE.dailyCapEth, leftEth: (maxClaims - claims) * SITE.dropEth },
    ensToday: { capEth: SITE.ensDailyCapEth, leftEth: ensLeft * SITE.dropEth },
    daily,
    byHour,
    recent,
  };
}
