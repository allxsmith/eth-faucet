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

  /** Public origin of the site, like https://faucet.example.com. */
  SITE_URL: string;
  /** ETH per claim. Default 1. */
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
  /**
   * Fresh chain reads for /api/stats per UTC day (one balance call and one
   * Blockscout call each). Past it, the page shows the counts without the
   * balance and payouts until the next UTC day. Default 2000.
   */
  STATS_DAILY_READS?: string;
  /**
   * Blockscout API (v2) for Sepolia, read for the page's recent payouts. It
   * needs no key. Default https://eth-sepolia.blockscout.com/api/v2.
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
}
