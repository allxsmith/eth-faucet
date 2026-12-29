# Deploying to Cloudflare

GitHub builds, Cloudflare runs. `.github/workflows/deploy.yml` runs on every
push to `main` (or by hand from the Actions tab) in two jobs. **build**:
lint, typecheck, tests, build with `VITE_FAUCET_API_URL=/api`, and bundle the
worker with `wrangler deploy --dry-run`, all with no secrets. **deploy**, in
the `production` environment: take those built files, apply D1 migrations,
then upload the bundle with `wrangler deploy --no-bundle`. The deploy job
installs none of the project's packages, so a bad dependency can't see the
Cloudflare token.
The worker serves the site and `/api` at https://cosmicwhale.dev.

## Already in place

- `cosmicwhale.dev` is an active zone in the Cloudflare account.
- D1 database `cosmic-whale-faucet`, id in `wrangler.toml`.
- `wrangler.toml` attaches `cosmicwhale.dev` as a Workers Custom Domain, so
  the first deploy creates its DNS record and certificate.

## GitHub environments (Settings > Environments)

The Cloudflare token lives in two GitHub environments, not in repository
secrets, so that only workflows running from `main` can read it. A repository
secret can be read by a workflow on any branch of this repo.

1. **New environment `production`.** Deployment branches and tags: Selected
   branches and tags, add `main`. Optionally tick Required reviewers and add
   yourself, so every deploy waits for your click. Add the two environment
   secrets below.
2. **New environment `preview`.** Deployment branches: `main` only, as above.
   No reviewer (previews run on every PR push). Add the same two secrets, or
   better, a second token limited to the preview Worker.
3. Once a deploy from `main` has worked with the environments, delete the
   repository-level `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID`
   (Settings > Secrets and variables > Actions).
4. Protect `main` (Settings > Rules > Rulesets, or Branches): require a pull
   request and the CI checks, and block force pushes and deletion.

If the environments don't exist when `deploy.yml` first runs, GitHub makes
an empty `production` environment with no secrets and the deploy fails. Make
them first, then merge.

| Name | Value |
| --- | --- |
| `CLOUDFLARE_ACCOUNT_ID` | The account id (in the dashboard URL, or Workers & Pages overview) |
| `CLOUDFLARE_API_TOKEN` | An API token, below |

The API token (My Profile > API Tokens > Create Token): start from the
"Edit Cloudflare Workers" template and add **Account > D1 > Edit**. Limit it to
this account, and its zone resources to `cosmicwhale.dev`. That gives Workers
Scripts Edit (create and deploy the worker), Workers Routes Edit on the zone
(the Custom Domain) and D1 Edit (migrations).

## Pull request previews

Pull requests from this repo get a preview on a separate Worker,
`cosmic-whale-faucet-preview` (`wrangler.preview.toml`), at
`pr-<number>-cosmic-whale-faucet-preview.<account subdomain>.workers.dev`.
That Worker only serves files: the site built in demo mode and its Storybook
at `/storybook/`. It has no D1 database, cron or secrets.

It takes two workflows, so the Cloudflare token never meets the PR's code:

- `pr-preview.yml` builds the PR with no secrets and uploads the files and
  the PR number. When a PR closes, it uploads only the PR number.
- `pr-preview-deploy.yml` runs from `main` after that and checks the number
  against GitHub. For an open PR it puts the files on the preview Worker with
  the `preview` environment's two secrets and keeps one comment on the PR current
  with the links. For a closed PR it deletes the preview.

The deploy step makes the Worker on its first run. The account needs a
workers.dev subdomain (Workers & Pages shows it; Cloudflare asks you to pick
one the first time you open it). Forks and Dependabot get no preview.

## Worker secrets (on the worker in Cloudflare, not in GitHub)

Set after the first deploy, in Workers & Pages > cosmic-whale-faucet >
Settings > Variables and Secrets (type Secret), or `npx wrangler secret put`.
They stay across deploys. Until they're set the page loads but claims fail.

| Name | What |
| --- | --- |
| `FINGERPRINT_SECRET` | `openssl rand -hex 32`. Never change it: that resets every cooldown |
| `SESSION_SECRET` | `openssl rand -hex 32` |
| `FAUCET_PRIVATE_KEY` | A fresh hot-wallet key used only here, holding a little Sepolia ETH |
| `SEPOLIA_RPC_URL` | Sepolia RPC endpoint (Infura, below) |
| `MAINNET_RPC_URL` | Mainnet RPC endpoint (Infura, below), ENS reads only. Unset hides ENS sign-in |
| `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET` | GitHub OAuth App, callback `https://cosmicwhale.dev/api/auth/github/callback` |
| `X_CLIENT_ID`, `X_CLIENT_SECRET` | X OAuth 2.0 Web App, callback `https://cosmicwhale.dev/api/auth/x/callback`. Unset hides X sign-in |
| `TURNSTILE_SECRET_KEY` | Cloudflare Turnstile secret key (below). With `REQUIRE_TURNSTILE="true"`, claims and X and ENS sign-in pause until it and the site key are set |
| `ETHERSCAN_API_KEY` | Free Etherscan API key (below), for the recent claims table. Unset, the table shows only a link to Etherscan; claims aren't affected |

### Etherscan key (the recent claims table)

1. Sign up at https://etherscan.io/register. The free plan covers Sepolia.
2. Open https://etherscan.io/apidashboard, press Add, name the key and copy it.
3. Set it as the worker secret `ETHERSCAN_API_KEY` (type Secret, or
   `npx wrangler secret put ETHERSCAN_API_KEY`). Never put it in
   `wrangler.toml`.

The table fills in within about 5 minutes (the stats are cached that long). If
it doesn't, look in Workers Logs for a word that starts with `stats_payouts_`
(docs/backend.md, "Live stats"). The free plan is for non-commercial use and
needs the "Powered by Etherscan.io APIs" credit under the table.

### Turnstile (the human check on claims and X and ENS sign-in)

1. Cloudflare dashboard > Turnstile > Add widget. Name it, add the hostname
   `cosmicwhale.dev`, widget mode Managed, no pre-clearance. Create.
2. Copy the **site key** (public) into `wrangler.toml` under `[vars]` as
   `TURNSTILE_SITE_KEY = "…"` and merge that change, or add it as a plain-text
   variable on the worker.
3. Copy the **secret key** into the worker secret `TURNSTILE_SECRET_KEY`
   (`npx wrangler secret put TURNSTILE_SECRET_KEY`, or the dashboard as above).

The page renders the widget with appearance "interaction-only", so it runs
out of sight and only shows when Cloudflare wants the person to do something
(tick a box). Keep the widget's mode as **Managed** in the dashboard: that's
the mode that can still ask a doubtful visitor. Invisible mode never asks, it
just fails them.

The same widget serves the claim (action `claim`) and X and ENS sign-in
(action `signin`); the worker checks the action matches. Until both keys are
set, claims and X and ENS sign-in answer "human check not set up". To run without
the check, set `REQUIRE_TURNSTILE = "false"` in `wrangler.toml`.

## Nothing to run yourself

Everything runs on Cloudflare: the Worker serves the page and `/api`, D1 holds
the 24-hour claim fingerprints, and a Cron Trigger clears old rows hourly. No
servers, containers or nodes.

The two RPC URLs are the one piece Cloudflare can't host: its Ethereum
Gateway (Web3 page in the dashboard) showed "no longer accepting new signups"
on Dec 12, 2026. Use a free Infura key instead: one key covers Sepolia and
mainnet, and the free tier's credits reset every day at midnight UTC, so a busy
day stops it until then rather than billing you.

1. Sign up at Infura and open the API key it makes for you.
2. Under the key's endpoints, make sure **Ethereum Mainnet** and **Sepolia**
   are turned on.
3. Set the worker secrets, with your key in place of `<KEY>`:

| Name | Value |
| --- | --- |
| `SEPOLIA_RPC_URL` | `https://sepolia.infura.io/v3/<KEY>` |
| `MAINNET_RPC_URL` | `https://mainnet.infura.io/v3/<KEY>` |

The daily ENS check budget (`ENS_DAILY_CHECKS`) keeps ENS sign-in from using
up the key's daily credits. To be sure a busy ENS day can never stop payouts,
use two Infura keys (one per URL), so mainnet reads and Sepolia sends draw on
separate daily credits.

## Email from GitHub and X

GitHub and X sign-ins that share a verified email, any verified email on the
GitHub account, get one claim a day between them (docs/backend.md, "One claim a day per email").

- **GitHub** needs nothing: the OAuth App asks for the `user:email` scope at
  sign-in. People who signed in before see GitHub's consent screen once more.
- **X** is in the check: its app's privacy and terms URLs and "Request email
  from users" were set on Dec 13, 2026, and `X_REQUEST_EMAIL` is `"true"`.
  If you ever switch that setting off, set `X_REQUEST_EMAIL = "false"` and
  `SITE.xRequestsEmail = false` first, or X sign-in breaks. X refuses any
  sign-in that asks for `users.email` without that setting. Setup for a new
  app:
  1. In the X developer console (console.x.com), open the app > Settings
     (Authentication settings).
  2. Add a **Privacy policy URL** (for example
     `https://cosmicwhale.dev/#privacy`) and a **Terms of service URL** (for
     example `https://cosmicwhale.dev/#rules`). X needs both before it shares
     emails.
  3. Switch on **Request email from users** and save.
  4. Set `X_REQUEST_EMAIL = "true"` in `wrangler.toml` and
     `SITE.xRequestsEmail = true` in `src/config.ts` (the Privacy section
     follows it) in one PR, and merge it. Both are `true` now.
  5. Sign in with X once on the live site and check it says "Verified".

## Pause switch

To stop every sign-in and payout at once, set `FAUCET_PAUSED` to `"true"`.
Fastest: Workers & Pages > cosmic-whale-faucet > Settings > Variables and
Secrets, edit `FAUCET_PAUSED` (type Text), Deploy. That lasts until the next
deploy from `main`, which puts back the value in `wrangler.toml`, so for a
longer stop change it there too. The page shows "paused for maintenance".

## Hardening steps that are yours

The worker limits sign-ins per visitor (the `AUTH_RATE_LIMITER` binding in
`wrangler.toml`, created on deploy) and caps billed X lookups and ENS checks
per day. Two settings outside the code close the rest of the gap:

1. **X auto-recharge.** In the X developer portal's billing page, switch off
   auto-recharge or lower it, so a flood of X sign-ins can spend at most the
   prepaid balance. The worker's `X_DAILY_LOOKUPS` budget (500, about $5 a
   day) is the first line; this is the backstop.
2. **A Cloudflare rate-limiting rule** (optional, stricter than the binding,
   which counts per location). In the dashboard: cosmicwhale.dev > Security >
   WAF > Rate limiting rules. Match URI path starts with `/api/auth/`, count
   by IP, for example 20 requests per minute, action Block. The free plan
   allows one such rule.
