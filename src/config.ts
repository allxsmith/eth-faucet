/**
 * Site settings in one place.
 *
 * Values marked "placeholder" stand in for decisions that are still open
 * (see docs/open-questions.md). Change them here and every section follows.
 */
export const SITE = {
  name: 'Cosmic Whale Faucet',
  network: 'Sepolia',
  /** ETH per claim. Keep in step with DROP_ETH in wrangler.toml. */
  dropEth: 1,
  /**
   * Placeholder: ETH the faucet may send in any 24 hours, everyone together
   * (250 claims at 1 ETH). Keep in step with DAILY_CAP_ETH in wrangler.toml.
   */
  dailyCapEth: 250,
  /**
   * The part of the daily cap that ENS sign-ins may claim, per UTC day. ENS
   * names are the cheapest way in. Keep in step with ENS_DAILY_CAP_ETH in
   * wrangler.toml.
   */
  ensDailyCapEth: 25,
  /** Hours between claims for one GitHub, X or ENS account. */
  cooldownHours: 24,
  /**
   * ETH the receiving wallet must already hold on Ethereum mainnet (not
   * spent). 0 means no such check, and the page doesn't mention it. Keep in
   * step with MIN_MAINNET_BALANCE_ETH in wrangler.toml. Off since Dec 12,
   * 2026; 0.001 turns it back on.
   */
  minMainnetBalanceEth: 0 as number,
  /**
   * Days a GitHub or X account must have existed before it can claim. Keep in
   * step with MIN_ACCOUNT_AGE_DAYS in wrangler.toml.
   */
  minAccountAgeDays: 30,
  /**
   * Whether X sign-in reads the account's confirmed email for the
   * one-claim-per-email check (GitHub always does). The Privacy section
   * follows it. Keep in step with X_REQUEST_EMAIL in wrangler.toml.
   */
  xRequestsEmail: false as boolean,
  /**
   * Placeholder: address people can send leftover Sepolia ETH back to.
   * Empty until the vault exists; the footer hides the copy button while empty.
   */
  donateAddress: '',
  /**
   * Where the faucet API lives, normally "/api" on the same site (the worker
   * serves both). Empty means demo mode: sign-in is pretend and no ETH is sent.
   */
  faucetApiUrl: import.meta.env.VITE_FAUCET_API_URL ?? '',
  repoUrl: 'https://github.com/allxsmith/eth-faucet',
} as const;

export const LINKS = {
  bestax: 'https://bestax.io',
  bestaxGithub: 'https://github.com/allxsmith/bestax',
  bestaxNpm: 'https://www.npmjs.com/package/@allxsmith/bestax-bulma',
  bestaxCharts: 'https://www.npmjs.com/package/@allxsmith/bestax-charts',
  etherscanTx: (hash: string) => `https://sepolia.etherscan.io/tx/${hash}`,
  etherscanAddress: (address: string) =>
    `https://sepolia.etherscan.io/address/${address}`,
} as const;
