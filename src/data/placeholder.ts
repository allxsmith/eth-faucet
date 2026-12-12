/**
 * Placeholder numbers so every section renders before the backend exists.
 * Generated from a fixed seed, so the page looks the same on every load and
 * in tests. Swap these for PoWFaucet or Etherscan data later.
 */

function seeded(seed: number) {
  let state = seed;
  return () => {
    state = (state * 1664525 + 1013904223) % 4294967296;
    return state / 4294967296;
  };
}

const rand = seeded(20261211);

export const stats = {
  balanceEth: 48_250,
  sentTodayEth: 182,
  claimsToday: 182,
  averageDropEth: 1,
};

/** ETH sent per day for the last 30 days. */
export const dailyDrips = Array.from({ length: 30 }, (_, i) => {
  const day = new Date(Date.UTC(2026, 10, 12 + i));
  return {
    day: day.toISOString().slice(5, 10),
    eth: Math.round(120 + rand() * 130),
  };
});

const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const HOURS = Array.from({ length: 24 }, (_, h) => `${h}`.padStart(2, '0'));

/** Claims by weekday and hour (UTC). */
export const claimsByHour = DAYS.flatMap(day =>
  HOURS.map(hour => ({ day, hour, claims: Math.round(rand() * 14) }))
);
export const heatmapDays = DAYS;
export const heatmapHours = HOURS;

export interface ClaimRow {
  id: string;
  address: string;
  amountEth: number;
  minutesAgo: number;
  status: 'confirmed' | 'pending';
  txHash: string;
}

function hex(length: number) {
  return Array.from({ length }, () =>
    Math.floor(rand() * 16).toString(16)
  ).join('');
}

/** The last 20 payouts. */
export const recentClaims: ClaimRow[] = Array.from({ length: 20 }, (_, i) => ({
  id: `claim-${i}`,
  address: `0x${hex(40)}`,
  amountEth: 1,
  minutesAgo: i * 7 + 1,
  status: i < 2 ? 'pending' : 'confirmed',
  txHash: `0x${hex(64)}`,
}));
