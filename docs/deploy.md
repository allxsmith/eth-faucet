# Deploying to Cloudflare

GitHub builds, Cloudflare runs. `.github/workflows/deploy.yml` runs on every
push to `main` (or by hand from the Actions tab): lint, typecheck, tests, build
with `VITE_FAUCET_API_URL=/api`, apply D1 migrations, then `wrangler deploy`.
The worker serves the site and `/api` at https://cosmicwhale.dev.

## Already in place

- `cosmicwhale.dev` is an active zone in the Cloudflare account.
- D1 database `cosmic-whale-faucet`, id in `wrangler.toml`.
- `wrangler.toml` attaches `cosmicwhale.dev` as a Workers Custom Domain, so
  the first deploy creates its DNS record and certificate.

## GitHub repository secrets (Settings > Secrets and variables > Actions)

| Name | Value |
| --- | --- |
| `CLOUDFLARE_ACCOUNT_ID` | The account id (in the dashboard URL, or Workers & Pages overview) |
| `CLOUDFLARE_API_TOKEN` | An API token, below |

The API token (My Profile > API Tokens > Create Token): start from the
"Edit Cloudflare Workers" template and add **Account > D1 > Edit**. Limit it to
this account, and its zone resources to `cosmicwhale.dev`. That gives Workers
Scripts Edit (create and deploy the worker), Workers Routes Edit on the zone
(the Custom Domain) and D1 Edit (migrations).

## Worker secrets (on the worker in Cloudflare, not in GitHub)

Set after the first deploy, in Workers & Pages > cosmic-whale-faucet >
Settings > Variables and Secrets (type Secret), or `npx wrangler secret put`.
They stay across deploys. Until they're set the page loads but claims fail.

| Name | What |
| --- | --- |
| `FINGERPRINT_SECRET` | `openssl rand -hex 32`. Never change it: that resets every cooldown |
| `SESSION_SECRET` | `openssl rand -hex 32` |
| `FAUCET_PRIVATE_KEY` | A fresh hot-wallet key used only here, holding a little Sepolia ETH |
| `SEPOLIA_RPC_URL` | Sepolia RPC endpoint (Alchemy, Infura, QuickNode…) |
| `MAINNET_RPC_URL` | Mainnet RPC endpoint, ENS reads only. Unset hides ENS sign-in |
| `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET` | GitHub OAuth App, callback `https://cosmicwhale.dev/api/auth/github/callback` |
| `X_CLIENT_ID`, `X_CLIENT_SECRET` | X OAuth 2.0 Web App, callback `https://cosmicwhale.dev/api/auth/x/callback`. Unset hides X sign-in |

## Nothing to run yourself

Everything runs on Cloudflare: the Worker serves the page and `/api`, D1 holds
the 24-hour claim fingerprints, and a Cron Trigger clears old rows hourly. No
servers, containers or nodes.

The two RPC URLs can stay inside Cloudflare too, with its **Ethereum Gateway**
(Web3 page in the dashboard). It supports Sepolia and mainnet and the methods
the worker uses (`eth_sendRawTransaction`, `eth_getTransactionCount`,
`eth_feeHistory`, `eth_estimateGas`, `eth_call`, `eth_chainId`). It's a paid
add-on with usage-based billing (500,000 requests included). A gateway is a
hostname on your zone, for example `eth.cosmicwhale.dev`, so the secrets would
be `https://eth.cosmicwhale.dev/v1/sepolia` and `…/v1/mainnet`. A gateway
hostname is public, so anyone who finds it can spend its requests: block it
with a WAF rule except for this worker, or keep the name unguessable.
Not yet tried against the real gateway.

If you'd rather not subscribe, a free Alchemy or Infura key gives both
networks from one account.
