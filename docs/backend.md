# Backend

The faucet API is a small [Cloudflare Worker](https://developers.cloudflare.com/workers/)
in `worker/`. The same worker serves the built site from `dist/`, so the page
and `/api` share one origin and its cookies. It replaces the earlier PoWFaucet
plan: instead of proof-of-work, people prove a paid or owned identity.

Until it is deployed the page runs in demo mode: sign-in is pretend and no ETH
is sent.

## How a claim works

1. **Verify.** One of:
   - **GitHub Pro.** OAuth with the `read:user` scope. The worker reads
     `plan.name` from `GET /user` and accepts `pro` (and the older paid
     personal plans `micro`, `small`, `medium`, `large`; change with
     `GITHUB_PAID_PLANS`).
   - **X Premium.** OAuth 2.0 with PKCE and the `users.read` scope only. X's
     docs also list `tweet.read` for this call; if X answers 403 without it,
     the person sees an `auth=x-refused` notice and we add the scope back. The
     worker reads `GET /2/users/me?user.fields=subscription_type,verified_type`
     and accepts `subscription_type` Premium or PremiumPlus; Basic and None
     don't count. If X leaves `subscription_type` out, a `blue` `verified_type`
     counts (only Premium tiers get it); `business` and `government` don't.
   - **ENS name.** The browser wallet signs a Sign-In with Ethereum message.
     The worker checks the signature (smart-contract wallets too) and that the
     signer owns the name on mainnet now. Only second-level `.eth` names count
     (`whale.eth`, not `pod.whale.eth`): subnames are free to make. Ownership
     is read from the ENSv2 ETH Registry (`findOwner`), falling back to the v1
     .eth registrar and Name Wrapper for names not yet migrated. Expired names
     have no owner.
2. **Fingerprint.** The worker computes
   `HMAC-SHA256(FINGERPRINT_SECRET, "<provider>:<account id or ENS name>")`.
   If that fingerprint claimed in the last 24 hours, it says so and stops.
3. **Session.** Otherwise it sets a signed, HttpOnly cookie that holds the
   provider, the fingerprint and a 15-minute expiry. Nothing is stored.
4. **Claim.** `POST /api/claim` with `{ "recipient": "0x… or name.eth" }`. The
   worker resolves the recipient on Sepolia, then in one SQL statement records
   the fingerprint and time if the account has no claim in the last 24 hours
   and fewer than `DAILY_CAP_ETH / DROP_ETH` claims of anyone fall in that
   window. Then it sends `DROP_ETH` from the hot wallet and returns the tx hash
   to the browser. If sending fails, the record is removed so the person can
   try again. The session cookie is cleared after a claim.

An hourly cron deletes rows older than 24 hours.

## Privacy

What is stored, in D1, table `claims` (see `worker/migrations/0001_claims.sql`):
`fingerprint` and `claimed_at`. Nothing else. There is no column for a wallet
address, ENS name, username, email, token, signer or transaction hash, and a
test fails if any of those turn up in the table or the logs.

- GitHub and X tokens are used once and dropped.
- The ENS signer address lives only in a signed cookie in the person's own
  browser for the 10 minutes between "challenge" and "verify".
- Logs carry fixed words only (`payout_failed`, `claim_cooldown` …), never
  ids, addresses or hashes. RPC errors aren't logged because they can quote
  the address.
- Wallet addresses only ever travel in POST bodies, never in URLs, so they
  don't show up in request logs.

What the site discloses it can't promise (see `src/components/PrivacySection.tsx`):
the on-chain transfer is public; for the length of one request the worker
holds the fingerprint and the address together in memory, so someone with
access to the server or to Cloudflare at that moment, or someone lining up
sign-in and transfer times, could connect them; whoever holds
`FINGERPRINT_SECRET` can test whether a given account claimed in the last 24
hours; and ENS ownership is public, so claiming to the wallet that owns the
name ties them together on-chain. The page suggests a different address.

## Limits

| Setting | Where | Value now |
| --- | --- | --- |
| ETH per claim | `DROP_ETH` (wrangler.toml) and `SITE.dropEth` | 1 |
| ETH per 24 hours, everyone | `DAILY_CAP_ETH` and `SITE.dailyCapEth` | 250 (250 claims) |
| Claims per account | fixed | 1 per rolling 24 hours |

Keep the worker vars and `src/config.ts` in step; the page shows the config
values.

Known gaps, fine for a start:

- Nonces: viem's nonce manager orders sends within one worker instance. Two
  instances sending at the same moment can clash; the losing claim fails,
  its record is removed and the person can retry. A Durable Object queue would
  fix this if it happens often.
- A send that the RPC accepted but then timed out on is treated as failed, so
  in rare cases one account could get two drops.
- GitHub Education gives students and teachers Pro for free; the API can't
  tell them from paying accounts.
- A 5-letter .eth name costs about $5 a year, less than GitHub Pro or X
  Premium, so ENS is the cheapest way in. The daily cap is the backstop.

## Setup (all yours to do)

1. **Cloudflare.** Done for cosmicwhale.dev: the D1 database
   `cosmic-whale-faucet` exists, its id and `SITE_URL` are in `wrangler.toml`,
   and GitHub Actions applies migrations and deploys on every push to main.
   See `docs/deploy.md` for the two GitHub secrets that workflow needs.
2. **GitHub OAuth App** (Settings, Developer settings, OAuth Apps, not a
   GitHub App: GitHub App user tokens don't return `plan`). Callback URL:
   `$SITE_URL/api/auth/github/callback`. Free.
3. **X developer app.** OAuth 2.0 on, type "Web App" (confidential client),
   callback `$SITE_URL/api/auth/x/callback`, read-only. X has no free tier for
   new developers; the API is pay-per-use with prepaid credits, and each
   sign-in makes one `GET /2/users/me` call (X lists user lookups at about
   $0.01 each; check the current price in the X developer portal). Skip this to
   launch with GitHub and ENS only: X sign-in hides itself when its client id
   and secret are unset.
4. **RPC URLs.** A Sepolia RPC URL for sending, and a mainnet RPC URL for ENS
   (reads only). Unset `MAINNET_RPC_URL` hides ENS sign-in.
5. **Hot wallet.** A fresh key used only for this faucet, funded with a small
   amount of Sepolia ETH and topped up from a vault. Never reuse a key that
   holds mainnet funds.
6. **Secrets**, each with `npx wrangler secret put NAME`:
   - `FINGERPRINT_SECRET`, `SESSION_SECRET`: 32+ random bytes each, for
     example `openssl rand -hex 32`. Keep `FINGERPRINT_SECRET` stable;
     changing it resets every cooldown.
   - `FAUCET_PRIVATE_KEY`, `SEPOLIA_RPC_URL`, `MAINNET_RPC_URL`
   - `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET`, `X_CLIENT_ID`, `X_CLIENT_SECRET`
7. **Build and deploy.** Push to main, or run "Deploy to Cloudflare" from the
   Actions tab. By hand: `VITE_FAUCET_API_URL=/api npm run build`, then
   `npx wrangler deploy`.

For local work, put the same names in `.dev.vars` (git ignores it), set
`SITE_URL = "http://localhost:8787"` there, and run `npx wrangler dev`.

## API

| Method and path | What it does |
| --- | --- |
| `GET /api/status` | Enabled sign-ins, whether a claim session is open, limits |
| `GET /api/auth/{github,x}/start` | Redirects to the provider's sign-in |
| `GET /api/auth/{github,x}/callback` | Checks the account, back to `/?auth=…#claim` |
| `POST /api/auth/ens/challenge` | `{ name, address }` → `{ message }` to sign |
| `POST /api/auth/ens/verify` | `{ signature }` → starts a claim session |
| `POST /api/claim` | `{ recipient }` → `{ txHash, amountEth }` |
| `POST /api/sign-out` | Ends the claim session |

POSTs must be JSON from the site's own origin.

## Never commit

Wallet keys or seed phrases, RPC URLs with keys, OAuth client secrets, or the
fingerprint and session secrets. `.gitignore` blocks `.env` files and
`.dev.vars`, and only `VITE_` variables reach the browser.
