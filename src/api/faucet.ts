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
  /**
   * The Cloudflare Turnstile site key when claims need a human check, so the
   * card can show the widget. Null or missing when they don't.
   */
  turnstileSiteKey?: string | null;
  /** True while the faucet is paused (its kill switch): no sign-ins or claims. */
  paused?: boolean;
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
  /** Every claim paid since the faucet opened, and the ETH they got; null when an older answer has none. */
  allTime: { claims: number; paidEth: number } | null;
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
  /** For cooldowns: when the next claim is allowed, in Unix seconds. */
  readonly nextClaimAt?: number;
  constructor(code: string, message: string, nextClaimAt?: number) {
    super(message);
    this.name = 'FaucetError';
    this.code = code;
    this.nextClaimAt = nextClaimAt;
  }
}

/** What the page needs from the faucet backend (worker/ in this repo). */
export interface FaucetClient {
  /** True when no ETH is really sent. The claim card says so. */
  readonly isDemo: boolean;
  status(): Promise<FaucetStatus>;
  /**
   * GitHub and X: leaves the page for the provider's sign-in, which comes back
   * to #claim. X needs the sign-in human check's token when one is asked for.
   */
  startSignIn(provider: 'github' | 'x', turnstileToken?: string): Promise<void>;
  /** ENS: asks the browser wallet to sign, proving it owns `name`. */
  signInWithEns(name: string, turnstileToken?: string): Promise<void>;
  signOut(): Promise<void>;
  /** `turnstileToken` is the widget's answer when the status asked for a human check. */
  claim(recipient: string, turnstileToken?: string): Promise<ClaimResult>;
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
  browser_cooldown: 'This browser already claimed in the last 24 hours.',
  email_cooldown:
    'An account with the same email already claimed in the last 24 hours, through GitHub or X. Each email gets one claim a day.',
  ens_signer_cooldown:
    'The wallet you signed with already claimed in the last 24 hours. Each wallet gets one ENS claim a day, however many names it owns.',
  network_blocked:
    "Claims from VPNs, Tor and cloud servers aren't accepted. Please try again from your home or mobile connection.",
  human_check_failed: "The human check didn't pass. Please complete it again and retry.",
  human_check_unavailable: "The human check couldn't be confirmed just now. Please try again.",
  human_check_not_set_up: "Claims are paused while the faucet's human check is being set up. Please check back soon.",
  wallet_needs_mainnet_eth:
    "To claim, the receiving wallet needs a little ETH on Ethereum mainnet. It isn't spent; it just shows the wallet is real.",
  wallet_check_unavailable: "The wallet's mainnet balance couldn't be checked just now. Please try again.",
  wallet_check_busy: "Today's wallet checks are used up. Please try again tomorrow (UTC).",
  name_lookup_busy: 'ENS name lookups have reached their limit for today. Please paste the 0x address instead.',
  payout_failed: "The faucet couldn't send just now, and your claim wasn't used. Please try again.",
  faucet_paused: 'The faucet is paused for maintenance, so sign-ins and claims are off. Please check back soon.',
  recipient_needs_too_much_gas:
    "That address is a contract that needs more gas to receive ETH than the faucet pays for. Please use a regular wallet address. Your claim wasn't used.",
  network_fees_high: "Sepolia's fees are unusually high right now, so payouts are waiting. Your claim wasn't used; please try again later.",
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
export function errorFor(code: string, extra?: { nextClaimAt?: number; minMainnetEth?: number }): FaucetError {
  let text = ERROR_TEXT[code] ?? 'Something went wrong. Please try again.';
  if (code === 'cooldown' && extra?.nextClaimAt) {
    text = `This account already claimed. It can claim again after ${new Date(
      extra.nextClaimAt * 1000
    ).toLocaleString()}.`;
  }
  if (code === 'email_cooldown' && extra?.nextClaimAt) {
    text = `An account with the same email already claimed, through GitHub or X. It can claim again after ${new Date(
      extra.nextClaimAt * 1000
    ).toLocaleString()}.`;
  }
  if (code === 'ens_signer_cooldown' && extra?.nextClaimAt) {
    text = `The wallet you signed with already claimed. Each wallet gets one ENS claim a day, however many names it owns. It can claim again after ${new Date(
      extra.nextClaimAt * 1000
    ).toLocaleString()}.`;
  }
  if (code === 'browser_cooldown' && extra?.nextClaimAt) {
    text = `This browser already claimed. It can claim again after ${new Date(
      extra.nextClaimAt * 1000
    ).toLocaleString()}.`;
  }
  if (code === 'wallet_needs_mainnet_eth' && extra?.minMainnetEth) {
    text = `To claim, the receiving wallet needs at least ${extra.minMainnetEth} ETH on Ethereum mainnet. It isn't spent; it just shows the wallet is real.`;
  }
  return new FaucetError(code, text, extra?.nextClaimAt);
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
    const data = (await response.json().catch(() => ({}))) as T & {
      error?: string;
      nextClaimAt?: number;
      minMainnetEth?: number;
    };
    if (!response.ok) throw errorFor(data.error ?? 'unknown', data);
    return data;
  }

  return {
    isDemo: false,
    async status() {
      const response = await fetch(`${root}/status`, { credentials: 'same-origin' });
      const data = (await response.json()) as FaucetStatus;
      return {
        providers: data.providers ?? [],
        signedIn: data.signedIn ?? null,
        turnstileSiteKey: data.turnstileSiteKey ?? null,
        paused: data.paused === true,
      };
    },
    async startSignIn(provider, turnstileToken) {
      // The token works once and says nothing about who; X sign-in needs it.
      const human = turnstileToken ? `?human=${encodeURIComponent(turnstileToken)}` : '';
      window.location.assign(`${root}/auth/${provider}/start${human}`);
    },
    async signInWithEns(name, turnstileToken) {
      const ethereum = wallet();
      if (!ethereum) throw errorFor('no_wallet');
      const [address] = (await ethereum.request({ method: 'eth_requestAccounts' })) as string[];
      const { message } = await post<{ message: string }>('/auth/ens/challenge', { name, address, turnstileToken });
      const signature = await ethereum.request({
        method: 'personal_sign',
        params: [utf8Hex(message), address],
      });
      await post('/auth/ens/verify', { signature });
    },
    async signOut() {
      await post('/sign-out', {});
    },
    claim: (recipient, turnstileToken) => post<ClaimResult>('/claim', { recipient, turnstileToken }),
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
      // A copy cached just before this number shipped doesn't have it yet.
      return { ...data, allTime: data.allTime ?? null };
    },
  };
}

export const faucet: FaucetClient = SITE.faucetApiUrl
  ? createHttpFaucet(SITE.faucetApiUrl)
  : createDemoFaucet();
