/** The few D1 methods the worker uses, so tests can swap in SQLite. */
export interface D1Like {
  prepare(sql: string): D1StatementLike;
}

export interface D1StatementLike {
  bind(...values: unknown[]): D1StatementLike;
  run(): Promise<{ meta: { changes: number } }>;
  first<T = Record<string, unknown>>(): Promise<T | null>;
  all<T = Record<string, unknown>>(): Promise<{ results: T[] }>;
}

/** A Workers rate limiting binding ([[ratelimits]] in wrangler.toml). */
export interface RateLimitLike {
  limit(options: { key: string }): Promise<{ success: boolean }>;
}

/** The Workers Analytics Engine method the worker uses ([[analytics_engine_datasets]]). */
export interface AnalyticsLike {
  writeDataPoint(point: { blobs?: string[]; doubles?: number[]; indexes?: string[] }): void;
}

export interface AssetsLike {
  fetch(request: Request): Promise<Response>;
}

/**
 * Settings and secrets. Secrets come only from `wrangler secret put` (or
 * `.dev.vars` locally, which git ignores). Never put them in wrangler.toml.
 */
export interface Env {
  DB: D1Like;
  ASSETS?: AssetsLike;
  /**
   * Per-visitor limit on /api/auth/* (see wrangler.toml). Keyed by a keyed
   * hash of the visitor's IP, never the IP itself. Unset means no limit
   * (tests, or a local run without the binding).
   */
  AUTH_RATE_LIMITER?: RateLimitLike;
  /**
   * Workers Analytics Engine dataset for anonymous funnel counts (see
   * events.ts and wrangler.toml). Unset means nothing is counted.
   */
  FUNNEL?: AnalyticsLike;

  /** Public origin of the site, like https://faucet.example.com. */
  SITE_URL: string;
  /** ETH per claim. Default 2.5. */
  DROP_ETH?: string;
  /** ETH the faucet may send in any 24 hours, everyone together. Default 250. */
  DAILY_CAP_ETH?: string;
  /**
   * ETH that ENS sign-ins may claim per UTC day, inside DAILY_CAP_ETH. ENS is
   * the cheapest way in, so it gets a smaller share. Default 25.
   */
  ENS_DAILY_CAP_ETH?: string;
  /** Billed X account lookups allowed per UTC day (about $0.01 each). Default 500. */
  X_DAILY_LOOKUPS?: string;
  /** ENS sign-in steps that read mainnet, allowed per UTC day. Default 3000. */
  ENS_DAILY_CHECKS?: string;
  /** Billed X lookups one visitor (IPv4 address or IPv6 /48) may use per UTC day. Default 5. */
  X_LOOKUPS_PER_VISITOR?: string;
  /** ENS checks one visitor may use per UTC day (a sign-in takes two). Default 40. */
  ENS_CHECKS_PER_VISITOR?: string;
  /**
   * Blockscout API (v2) for Sepolia, read for the page's recent payouts.
   * Default https://api.blockscout.com/11155111/api/v2 with BLOCKSCOUT_API_KEY
   * set, https://eth-sepolia.blockscout.com/api/v2 without. The key is sent to
   * whatever URL is set here.
   */
  BLOCKSCOUT_API_URL?: string;
  /** Comma list of GitHub plan names that count as paid. Default below. */
  GITHUB_PAID_PLANS?: string;

  /** Secret: keys the account fingerprint. Keep it stable; changing it resets every cooldown. */
  FINGERPRINT_SECRET: string;
  /** Secret: signs the short-lived sign-in and session cookies. */
  SESSION_SECRET: string;

  /** GitHub OAuth App. Leave both unset to hide GitHub sign-in. */
  GITHUB_CLIENT_ID?: string;
  GITHUB_CLIENT_SECRET?: string;
  /** X OAuth 2.0 app (confidential client). Leave both unset to hide X sign-in. */
  X_CLIENT_ID?: string;
  X_CLIENT_SECRET?: string;

  /** Secret: private key of the hot wallet that pays claims. */
  FAUCET_PRIVATE_KEY: string;
  /** Secret: Sepolia JSON-RPC URL (often holds an API key). */
  SEPOLIA_RPC_URL: string;
  /**
   * Secret: Ethereum mainnet JSON-RPC URL, used only to read who owns an ENS
   * name and to check signatures. Leave unset to hide ENS sign-in.
   */
  MAINNET_RPC_URL?: string;
  /**
   * Secret: Blockscout API key (free plan), for the page's recent payouts.
   * Unset, they're asked for without a key, which Blockscout often refuses:
   * the table then shows only a link to Etherscan and the rest is unaffected.
   */
  BLOCKSCOUT_API_KEY?: string;

  /**
   * "true" to ask for a Cloudflare Turnstile human check on every claim. With
   * it on and TURNSTILE_SITE_KEY or TURNSTILE_SECRET_KEY unset, claims are
   * refused with `human_check_not_set_up` until both are set. Default off.
   * When on, ENS sign-in and X sign-in need a passed check too.
   */
  REQUIRE_TURNSTILE?: string;
  /** Turnstile widget's site key (public; the page reads it from /api/status). */
  TURNSTILE_SITE_KEY?: string;
  /** Secret: Turnstile widget's secret key, for siteverify. */
  TURNSTILE_SECRET_KEY?: string;
  /**
   * ETH the receiving wallet must already hold on Ethereum mainnet, so a farm
   * of fresh wallets costs real money. "0" or unset turns the check off.
   */
  MIN_MAINNET_BALANCE_ETH?: string;
  /**
   * Days a GitHub or X account must have existed before it can claim. "0" or
   * unset turns the check off. ENS names have no account age to read.
   */
  MIN_ACCOUNT_AGE_DAYS?: string;
  /**
   * Comma list of network (AS) numbers whose visitors can't sign in or claim:
   * cloud hosts and VPN providers. Read from Cloudflare's request.cf.asn in
   * memory only. Unset means none.
   */
  BLOCKED_ASNS?: string;
  /** "true" to refuse Tor exit nodes (Cloudflare reports their country as T1). */
  BLOCK_TOR?: string;

  /**
   * Most gas one payout may use. A plain transfer takes 21,000; a recipient
   * contract that needs more is refused before anything is signed. Default
   * 60000.
   */
  MAX_PAYOUT_GAS?: string;
  /** Highest fee per gas a payout may pay, in gwei. Above it, payouts wait. Default 50. */
  MAX_FEE_GWEI?: string;
  /** "true" stops every sign-in and payout at once (the kill switch). */
  FAUCET_PAUSED?: string;
  /**
   * Mainnet balance checks on receiving wallets per UTC day, a budget of its
   * own so ENS sign-in traffic can't use it up. Default 3000.
   */
  WALLET_DAILY_CHECKS?: string;
  /** The share of WALLET_DAILY_CHECKS one visitor may use per UTC day. Default 10. */
  WALLET_CHECKS_PER_VISITOR?: string;
  /**
   * "true" to ask X for the account's confirmed email (users.email scope,
   * confirmed_email field), so GitHub and X sign-ins with the same email
   * share one claim a day. Turn it on only after the X app's "Request email
   * from users" setting is on: without it X refuses the sign-in. Unset or
   * "false" leaves X sign-ins out of the email check. wrangler.toml sets it.
   */
  X_REQUEST_EMAIL?: string;
}
