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

The two RPC URLs can stay inside Cloudflare too, with its **Ethereum Gateway**.
It supports Sepolia and mainnet and the methods the worker uses
(`eth_sendRawTransaction`, `eth_getTransactionCount`, `eth_feeHistory`,
`eth_estimateGas`, `eth_call`, `eth_chainId`). It's a paid add-on with
usage-based billing (500,000 requests included). Not yet tried against the
real gateway.

### Set up the Ethereum Gateway

1. **Subscribe** (paid): dashboard > `cosmicwhale.dev` > **Web3** > subscribe
   to the Ethereum Gateway.
2. **Create the gateway**: Web3 > **Create Gateway**. Hostname: a subdomain
   nobody would guess, like `rpc-<random>.cosmicwhale.dev`. Type: **Ethereum**.
   Deploy. Cloudflare adds the DNS record itself.
3. **Billing alert**: Notifications > Add > **Usage Based Billing**, product
   Web3, at a request count you're happy with.
4. **Lock it to this worker** (the hostname is public, so anyone who finds it
   could spend your requests). In **Zero Trust** (the free plan is enough):
   - Access controls > Service credentials > **Create Service Token**, name it
     `faucet-worker`. Copy the Client ID and Client Secret; the secret is shown
     once.
   - Access controls > Applications > **Add** > Self-hosted, domain = the
     gateway hostname. Add one policy: Action **Service Auth**, Include
     **Service Token** `faucet-worker`. Save.
5. **Worker secrets** (table above, plus two more):

| Name | Value |
| --- | --- |
| `SEPOLIA_RPC_URL` | `https://<gateway host>/v1/sepolia` |
| `MAINNET_RPC_URL` | `https://<gateway host>/v1/mainnet` |
| `RPC_ACCESS_CLIENT_ID` | The service token's Client ID |
| `RPC_ACCESS_CLIENT_SECRET` | The service token's Client Secret |

The worker sends the two `CF-Access-Client-*` headers on every RPC call when
both are set (`worker/src/rpc.ts`), and nothing extra when they're not, so a
plain Alchemy or Infura URL still works.

If you'd rather not subscribe, a free Alchemy or Infura key gives both
networks from one account.
