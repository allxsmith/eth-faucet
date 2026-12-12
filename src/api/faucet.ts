import { SITE } from '../config';
import { demoStats } from '../data/demoStats';

export interface ClaimResult {
  txHash: string;
  amountEth: number;
}

/** Ways to prove a paid or owned identity before claiming. */
export type Provider = 'github' | 'x' | 'ens';

export const PROVIDER_LABELS: Record<Provider, string> = {
  github: 'GitHub Pro',
  x: 'X Premium',
  ens: 'ENS name',
};

export interface FaucetStatus {
  /** Sign-in methods the server has set up. */
  providers: Provider[];
  /** Set while a short claim session is open. */
  signedIn: { provider: Provider } | null;
}

/** One payout from the faucet wallet, as the chain shows it. */
export interface RecentPayout {
  hash: string;
  to: string;
  amountEth: number;
  /** Unix seconds. */
  timestamp: number;
  status: 'confirmed' | 'pending';
}

/** The live numbers the worker serves at /api/stats (worker/src/stats.ts). */
export interface FaucetStats {
  /** Unix seconds when the numbers were read. */
  updatedAt: number;
  /** The faucet wallet's public address, or null if unknown. */
  faucetAddress: string | null;
  /** The wallet's Sepolia balance, or null when the RPC didn't answer. */
  balanceEth: number | null;
  dropEth: number;
  /** The rolling 24-hour cap for everyone together. */
  last24h: { claims: number; claimedEth: number; capEth: number; leftEth: number };
  /** ENS sign-ins' share of today's ETH (UTC), or null when ENS sign-in is off. */
  ensToday: { capEth: number; leftEth: number } | null;
  /** ETH sent per UTC day (YYYY-MM-DD), the last 30 days, oldest first. */
  daily: { day: string; eth: number }[];
  /** Payouts in the last 30 days by weekday (0 is Monday) and hour, UTC. */
  byHour: { weekday: number; hour: number; payouts: number }[];
  /** The last payouts, newest first, or null when they couldn't be read. */
  recent: RecentPayout[] | null;
}

/** An error with a short code from the server and a sentence for people. */
export class FaucetError extends Error {
  readonly code: string;
  constructor(code: string, message: string) {
    super(message);
    this.name = 'FaucetError';
    this.code = code;
  }
}

/** What the page needs from the faucet backend (worker/ in this repo). */
export interface FaucetClient {
  /** True when no ETH is really sent. The claim card says so. */
  readonly isDemo: boolean;
  status(): Promise<FaucetStatus>;
  /** GitHub and X: leaves the page for the provider's sign-in, which comes back to #claim. */
  startSignIn(provider: 'github' | 'x'): Promise<void>;
  /** ENS: asks the browser wallet to sign, proving it owns `name`. */
  signInWithEns(name: string): Promise<void>;
  signOut(): Promise<void>;
  claim(recipient: string): Promise<ClaimResult>;
  /** The faucet's live numbers: balance, what's left today, charts, recent payouts. */
  stats(): Promise<FaucetStats>;
}

const ERROR_TEXT: Record<string, string> = {
  not_signed_in: 'Your sign-in ran out. Please sign in again.',
  cooldown: 'This account already claimed in the last 24 hours.',
  daily_cap: 'The faucet has sent its daily limit. Please try again later.',
  bad_recipient: "That address or ENS name didn't resolve. ENS names are looked up on Ethereum mainnet.",
  faucet_empty: 'The faucet is out of Sepolia ETH right now, so claims are paused. Please check back soon.',
  wallet_cooldown: 'That wallet already got ETH from the faucet today. Each wallet gets one payout per day (UTC).',
  ip_cooldown:
    'Someone on your internet connection already claimed today. Each connection gets one payout per day (UTC), so people on a shared network (an office, a campus, some mobile carriers) share it.',
  browser_cooldown: 'This browser already claimed in the last 24 hours.',
  name_lookup_busy: 'ENS name lookups have reached their limit for today. Please paste the 0x address instead.',
  payout_failed: "The faucet couldn't send just now, and your claim wasn't used. Please try again.",
  payout_unconfirmed:
    "The send may have gone through, but the network didn't confirm it. Check your address on Sepolia Etherscan in a few minutes. Today's claim stays used so nobody is paid twice.",
  ens_daily_cap: 'ENS sign-ins have used their share of today’s ETH. GitHub Pro and X Premium can still claim, or try ENS again tomorrow.',
  ens_busy: 'ENS sign-in has hit its limit for today. GitHub Pro and X Premium still work.',
  rate_limited: 'Too many tries from your connection. Please wait a minute and try again.',
  not_second_level_eth: 'Use a .eth name like whale.eth. Subnames like pod.whale.eth don’t count.',
  ens_not_registered: 'That .eth name is not registered, or it has expired.',
  ens_not_owner: 'The connected wallet does not own that .eth name.',
  ens_challenge_expired: 'The signing request ran out. Please try again.',
  bad_signature: "The signature didn't match the wallet that owns the name.",
  ens_unavailable: "ENS couldn't be checked just now. Please try again.",
  no_wallet: 'ENS sign-in needs a browser wallet such as MetaMask or Rabby.',
  stats_unavailable: "The faucet's live numbers couldn't load just now.",
};

/** The FaucetError the page shows for a server error code. */
export function errorFor(code: string, extra?: { nextClaimAt?: number }): FaucetError {
  let text = ERROR_TEXT[code] ?? 'Something went wrong. Please try again.';
  if (code === 'cooldown' && extra?.nextClaimAt) {
    text = `This account already claimed. It can claim again after ${new Date(
      extra.nextClaimAt * 1000
    ).toLocaleString()}.`;
  }
  if (code === 'browser_cooldown' && extra?.nextClaimAt) {
    text = `This browser already claimed. It can claim again after ${new Date(
      extra.nextClaimAt * 1000
    ).toLocaleString()}.`;
  }
  return new FaucetError(code, text);
}

function fakeTxHash(): string {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return `0x${Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('')}`;
}

/** A stand-in backend: sign-in always works and claims return a made-up tx hash. */
export function createDemoFaucet(delayMs = 1200): FaucetClient {
  let signedIn: Provider | null = null;
  return {
    isDemo: true,
    status: async () => ({
      providers: ['github', 'x', 'ens'],
      signedIn: signedIn ? { provider: signedIn } : null,
    }),
    startSignIn: async provider => {
      signedIn = provider;
    },
    signInWithEns: async name => {
      if (!/^[^.\s]+\.eth$/i.test(name.trim())) throw errorFor('not_second_level_eth');
      signedIn = 'ens';
    },
    signOut: async () => {
      signedIn = null;
    },
    claim: async () => {
      if (!signedIn) throw errorFor('not_signed_in');
      await new Promise(resolve => setTimeout(resolve, delayMs));
      signedIn = null;
      return { txHash: fakeTxHash(), amountEth: SITE.dropEth };
    },
    stats: async () => demoStats(Math.floor(Date.now() / 1000)),
  };
}

interface Eip1193 {
  request(args: { method: string; params?: unknown[] }): Promise<unknown>;
}

function utf8Hex(text: string): string {
  return `0x${Array.from(new TextEncoder().encode(text), b => b.toString(16).padStart(2, '0')).join('')}`;
}

/** Talks to the worker at `base` (same origin, so its cookies work). */
export function createHttpFaucet(
  base: string,
  wallet: () => Eip1193 | undefined = () => (window as { ethereum?: Eip1193 }).ethereum
): FaucetClient {
  const root = base.replace(/\/+$/, '');

  async function post<T>(path: string, body: unknown): Promise<T> {
    const response = await fetch(`${root}${path}`, {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const data = (await response.json().catch(() => ({}))) as T & { error?: string; nextClaimAt?: number };
    if (!response.ok) throw errorFor(data.error ?? 'unknown', data);
    return data;
  }

  return {
    isDemo: false,
    async status() {
      const response = await fetch(`${root}/status`, { credentials: 'same-origin' });
      const data = (await response.json()) as FaucetStatus;
      return { providers: data.providers ?? [], signedIn: data.signedIn ?? null };
    },
    async startSignIn(provider) {
      window.location.assign(`${root}/auth/${provider}/start`);
    },
    async signInWithEns(name) {
      const ethereum = wallet();
      if (!ethereum) throw errorFor('no_wallet');
      const [address] = (await ethereum.request({ method: 'eth_requestAccounts' })) as string[];
      const { message } = await post<{ message: string }>('/auth/ens/challenge', { name, address });
      const signature = await ethereum.request({
        method: 'personal_sign',
        params: [utf8Hex(message), address],
      });
      await post('/auth/ens/verify', { signature });
    },
    async signOut() {
      await post('/sign-out', {});
    },
    claim: recipient => post<ClaimResult>('/claim', { recipient }),
    async stats() {
      // Skip the browser's copy, so a refresh after a claim shows it.
      const response = await fetch(`${root}/stats`, { cache: 'no-store' });
      const data = (await response.json().catch(() => null)) as FaucetStats | null;
      if (
        !response.ok ||
        !data ||
        !Array.isArray(data.daily) ||
        !Array.isArray(data.byHour) ||
        !data.last24h ||
        typeof data.updatedAt !== 'number'
      ) {
        throw errorFor('stats_unavailable');
      }
      return data;
    },
  };
}

export const faucet: FaucetClient = SITE.faucetApiUrl
  ? createHttpFaucet(SITE.faucetApiUrl)
  : createDemoFaucet();
