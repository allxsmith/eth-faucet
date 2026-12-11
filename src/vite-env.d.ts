/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** URL of the PoWFaucet server. Unset means demo mode. */
  readonly VITE_FAUCET_API_URL?: string;
}
