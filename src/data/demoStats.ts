/**
 * Made-up numbers for demo mode (no backend, as on PR previews) and for
 * stories. Generated from a fixed seed, so they look the same on every load.
 * The real numbers come from the worker's /api/stats.
 */
import type { FaucetStats } from '../api/faucet';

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
  const today = Math.floor(now / 86_400);
  const daily = Array.from({ length: 30 }, (_, i) => ({
    day: new Date((today - 29 + i) * 86_400_000).toISOString().slice(0, 10),
    eth: Math.round(120 + rand() * 130),
  }));
  const byHour = Array.from({ length: 7 * 24 }, (_, i) => ({
    weekday: Math.floor(i / 24),
    hour: i % 24,
    payouts: Math.round(rand() * 14),
  }));
  const recent = Array.from({ length: 20 }, (_, i) => ({
    hash: `0x${hex(rand, 64)}`,
    to: `0x${hex(rand, 40)}`,
    amountEth: 1,
    timestamp: now - (i * 7 + 1) * 60,
    status: i < 2 ? ('pending' as const) : ('confirmed' as const),
  }));
  return {
    updatedAt: now,
    // Made up, and marked "Example address" wherever the send-back ask shows it.
    faucetAddress: DEMO_FAUCET_ADDRESS,
    balanceEth: 1_250,
    dropEth: 1,
    last24h: { claims: 182, claimedEth: 182, capEth: 250, leftEth: 68 },
    ensToday: { capEth: 25, leftEth: 11 },
    daily,
    byHour,
    recent,
  };
}
