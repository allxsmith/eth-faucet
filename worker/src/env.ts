/** The few D1 methods the worker uses, so tests can swap in SQLite. */
export interface D1Like {
  prepare(sql: string): D1StatementLike;
}

export interface D1StatementLike {
  bind(...values: unknown[]): D1StatementLike;
  run(): Promise<{ meta: { changes: number } }>;
  first<T = Record<string, unknown>>(): Promise<T | null>;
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

  /** Public origin of the site, like https://faucet.example.com. */
  SITE_URL: string;
  /** ETH per claim. Default 1. */
  DROP_ETH?: string;
  /** ETH the faucet may send in any 24 hours, everyone together. Default 250. */
  DAILY_CAP_ETH?: string;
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
   * Secrets: a Cloudflare Access service token, sent with every RPC call so
   * only this worker gets past the Access policy on a Cloudflare Ethereum
   * Gateway hostname. Leave both unset for a plain RPC URL.
   */
  RPC_ACCESS_CLIENT_ID?: string;
  RPC_ACCESS_CLIENT_SECRET?: string;
}
