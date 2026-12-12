/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Faucet API base, normally "/api". Unset means demo mode. */
  readonly VITE_FAUCET_API_URL?: string;
}
