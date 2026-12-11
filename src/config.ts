/**
 * Site settings in one place.
 *
 * Values marked "placeholder" stand in for decisions that are still open
 * (see docs/open-questions.md). Change them here and every section follows.
 */
export const SITE = {
  name: 'bestax Sepolia faucet',
  network: 'Sepolia',
  /** Placeholder: ETH per claim. The plan suggests 1 ETH. */
  dropEth: 1,
  /** Placeholder: total ETH the faucet may send in a day. */
  dailyCapEth: 250,
  /** Hours between claims for one address or IP. */
  cooldownHours: 24,
  /**
   * Placeholder: address people can send leftover Sepolia ETH back to.
   * Empty until the vault exists; the footer hides the copy button while empty.
   */
  donateAddress: '',
  /** Where the PoWFaucet server lives. Empty means demo mode (no ETH sent). */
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

/** The command shown to developers in the built-with modal. */
export const CREATE_COMMAND = 'npm create bestax@latest';
