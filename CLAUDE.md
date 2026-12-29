# CLAUDE.md

Guidance for Claude Code and for every human contributor (the maintainer
included). Read this before changing anything. If a rule here is wrong, change
it in a PR like any other code.

## What this is

The Cosmic Whale Faucet (cosmicwhale.dev): a Sepolia ETH faucet whose every
screen is built with [bestax](https://bestax.io), the React component library
for Bulma. It exists to show bestax off, so the UI matters as much as the
backend.

- `src/`: Vite + React 19 + TypeScript site, built with `@allxsmith/bestax-bulma`
  and `@allxsmith/bestax-charts`. `src/api/faucet.ts` is the only code that
  talks to the backend; `createDemoFaucet()` is the stand-in for demo mode;
  stories use the fake in `src/stories/fakeFaucet.ts`.
- `worker/`: Cloudflare Worker that serves `dist/` and `/api/*`: GitHub and X
  OAuth, ENS (Sign-In with Ethereum) sign-in, the once-a-day check in D1, the
  payout with viem, and the cached public `/api/stats` behind the page's
  numbers. Hourly cron purges old claim rows and counts.
- `worker/migrations/`: D1 schema. `docs/backend.md` explains the claim flow
  and privacy design; `docs/deploy.md` lists every secret and setup step.
- Every push to `main` deploys to production through
  `.github/workflows/deploy.yml` (lint, typecheck, tests, build, D1
  migrations, `wrangler deploy`). Treat a merge to `main` as a release.
- Pull requests from this repo get a preview: the site in demo mode plus its
  Storybook at `/storybook/`, on a separate, assets-only Worker
  (`wrangler.preview.toml`) with no database, cron or secrets. A comment on
  the PR keeps the links current. `pr-preview.yml` builds the PR with no
  secrets; `pr-preview-deploy.yml` runs from `main`, deploys or deletes the
  preview, and is the only preview step that gets the Cloudflare token. Keep
  it that way: never give secrets to a job that runs PR code, never use
  `pull_request_target` (GitHub blocks it on public repos), and never add
  bindings, secrets or routes to `wrangler.preview.toml`.

## Commands

| Command | Use |
| --- | --- |
| `npm run dev` | Site in demo mode (no backend, no ETH sent) |
| `npm run lint` | Oxlint |
| `npm run typecheck` | `tsc -b` over site, worker, stories and config |
| `npm test` | Vitest: site (jsdom) and worker (node) projects |
| `npm run test:watch` | Vitest in watch mode |
| `npm run build` | Typecheck and build `dist/` |
| `npm run storybook` | Storybook on http://localhost:6006 |
| `npm run build-storybook` | Static Storybook in `storybook-static/` |

Before you push, run all of these and make sure they pass:

```bash
npm run lint && npm run typecheck && npm test && npm run build && npm run build-storybook
```

CI runs the same steps on every PR. Never merge red.

## Rules for every change

### Unit tests

- Every behaviour change ships with a test that fails without it. Bug fixes
  start with a failing test that reproduces the bug.
- Site tests live next to the code (`src/**/*.test.ts(x)`) and use Testing
  Library: query by role and label, the way a person finds things, not by
  class name.
- Worker tests live in `worker/test/` and run `handle()` with fakes for the
  store, payout and ENS (`worker/test/sqlite.ts` gives a real SQLite store, so
  the claim SQL is tested for real). No test may hit a live RPC, GitHub, X or
  Cloudflare.
- Keep the privacy tests in `worker/test/app.test.ts` passing and extend them
  whenever you add a column, a log event or a new provider. They are the proof
  behind the promise on the Privacy section.
- Don't delete, skip or loosen a test to get green. Fix the code, or explain in
  the PR why the test was wrong.

### Storybook

- Every UI component in `src/components/` has a `Component.stories.tsx`
  next to it, and `src/App.stories.tsx` shows the full page. Every new
  component gets one too.
- Stories are published to https://allxsmith.github.io/eth-faucet/ on every
  push to `main` (`.github/workflows/storybook-pages.yml`).
- Add or update a story whenever you change how a component looks or add a
  state (loading, error, empty, signed in, etc.).
- Stories use the fake faucet in `src/stories/fakeFaucet.ts`
  (`useFakeFaucet()`, one client per story), never the real backend. Show
  states that need clicks (errors, sending, after a claim) with a `play`
  function; `src/stories/play.ts` has the common steps.
- Check both color modes with the Theme toolbar button (dark is the default).
- `src/stories.test.tsx` renders every story and runs its `play` function
  in CI, so a broken story fails the build.

### Pull requests

- Branch from `main`, one change per PR, and fill in the PR template.
- Any PR that changes what a person sees needs **before and after
  screenshots** (or a short clip for animations and flows), in both dark and
  light mode and at mobile width (about 375px) when layout changes. Take them
  from `npm run dev` or Storybook. Never screenshot a real wallet's private
  data or a secret.
- List the tests you ran and the stories you added or changed.
- Check your change on the PR's preview (the "Preview" comment links the
  site and Storybook) and link the pages you checked in the PR. Previews
  run in demo mode, so test real claims locally against a dev backend, never
  on a preview. PRs from forks and Dependabot get no preview.
- Merging is the maintainer's call. Agents open PRs and never merge them.

### Agent review before merge

Before a PR is marked ready, the agent (or the contributor, in Claude Code)
runs both reviews on the branch and fixes or answers every finding:

1. `/code-review`: correctness, edge cases, tests that really cover the
   change, React issues (effects, stale state, keys), and the rules in this
   file.
2. `/security-review`: everything in the faucet security checklist below.

Or run `/pre-merge`, which does the local checks and both reviews in order.
Paste a short summary of each review's findings, and what was done about
them, into the PR's "Agent review" section. A PR that touches `worker/`,
`wrangler.toml`, a migration or a workflow always needs `/security-review`.

## Faucet security checklist

This wallet gives away money, and every bot on the internet wants it. Review
every backend change against this list.

**Secrets**
- Secrets live only as Worker secrets (`wrangler secret put`) and GitHub
  environment secrets (`production` for deploy.yml, `preview` for
  pr-preview-deploy.yml, both limited to `main`). Never move the Cloudflare
  token back to a repository secret, and never install or run the project's
  packages in a job that holds it: deploy.yml builds and bundles in a job
  with no secrets and only the pinned Wrangler runs next to the token. Never in the repo, `wrangler.toml`, `[vars]`, a test fixture or a
  `VITE_` variable: anything `VITE_` ships to every browser.
- Never log, return, or put in an error message a private key, OAuth token,
  client secret, session token, RPC URL (Infura URLs contain the key) or
  Etherscan request URL (its key goes in the query string). Workers traces
  record those URLs, so they stay off in `wrangler.toml`.
- `FINGERPRINT_SECRET` must never change: changing it resets every cooldown.
- For local work use a git-ignored `.dev.vars` and a throwaway wallet.

**Verifying people and inputs (always server-side)**
- The page's checks are for convenience. The worker re-checks everything.
- Addresses: validate with viem `isAddress`, store and send the checksummed
  `getAddress()` form, and refuse the zero address.
- ENS sign-in: the SIWE message must carry the site's domain and URI, chain id
  1, a random nonce, issued-at and expiry, and the signed challenge cookie is
  single-use (its nonce is marked used in `daily_marks`) and short-lived. Verify the signature with viem (covers
  smart-contract wallets) and re-check ownership after signing. Only
  second-level `.eth` names count; subnames are free to make.
- OAuth: keep `state` and PKCE checks; never accept an account the provider
  didn't confirm as paid in the same request.
- Every `POST` keeps `refuseCrossSite()` (same origin, JSON body). Cookies stay
  `__Host-`, `HttpOnly`, `Secure`, `SameSite=Lax`.

**Claims and limits**
- One claim per account per 24 hours and the daily cap are enforced in the
  single atomic SQL statement in `worker/src/store.ts`. Don't split it into a
  read then a write: two requests at once would both pass.
- Resolve the recipient before reserving, and release the reservation only
  when the node clearly refused the send (`not_sent` from `sendSafely()` in
  `worker/src/payout.ts`). When the outcome is unknown, keep it: a lost
  answer can still mean the ETH went out.
- ENS claims also take from ENS's own daily share (`ENS_DAILY_CAP_ETH`), and
  billed or RPC-heavy steps (X lookups, ENS checks) take from a daily budget
  in `daily_counts` (and from the visitor's share in `visitor_counts`) before
  they run. Sign-in and claim routes keep
  `overRateLimit()`.
- A payout also takes today's mark for the receiving wallet in `daily_marks`,
  and gives every mark and share back if a later step refuses or the send
  clearly failed. Keep marks keyed per day, with no time: that is what stops
  them being linked to an account. Don't add a per-IP payout limit (the user
  dropped it Dec 12, 2026): shared IPv4 addresses would lock out everyone
  behind them.
- Recipient names resolve on Ethereum mainnet and each lookup takes from the
  ENS checks budget. The claim's own mainnet balance read takes from its own
  `wallet_checks` budget (`WALLET_DAILY_CHECKS`), so ENS sign-in traffic can't
  starve claims; keep them separate.
- Every payout is checked against `MAX_PAYOUT_GAS` and `MAX_FEE_GWEI` before
  it's signed (`checkPayoutCost()` in `worker/src/payout.ts`). Never send
  without that check: a contract recipient could otherwise burn the
  wallet's ETH as gas. A refusal there is `not_sent`, so the claim is given
  back.
- `FAUCET_PAUSED="true"` stops every sign-in and payout before anything is
  counted or spent. New routes that spend money or RPC credits check it.
- X and ENS sign-in need a Turnstile token with the `signin` action (X as
  `?human=` on the start URL, ENS in the challenge body) before any X lookup
  or ENS check. GitHub sign-in costs nothing per try and skips it. Claims and sign-ins pause while the faucet's balance is
  under one drop.
- The session cookie is cleared after a claim and the signed
  `__Host-cwf_claimed` cookie (expiry only) is set for 24 hours; keep it that
  way. That cookie and the page's `cwf_claimed_until` localStorage stamp are
  hints, never the only check.
- Who can claim: networks in `BLOCKED_ASNS` and Tor (`BLOCK_TOR`) are refused
  at sign-in and claim; GitHub and X accounts younger than
  `MIN_ACCOUNT_AGE_DAYS` are refused, using `created_at` from the lookup that
  already runs (never add a second billed X call for it); the receiving
  wallet must hold `MIN_MAINNET_BALANCE_ETH` on mainnet (off, `"0"`, since
  Dec 12, 2026 on the owner's word; don't turn it back on unasked), read once
  and taken from the wallet checks budget, before any mark is taken; and with
  `REQUIRE_TURNSTILE="true"` every claim needs a Turnstile token verified
  server-side (action `claim`, this site's hostname), and refuses every claim
  when a key is missing. Never send the visitor's IP to siteverify, and never
  keep the ASN, the creation date or the balance.
- Drop size and caps come from `DROP_ETH`, `DAILY_CAP_ETH` and
  `ENS_DAILY_CAP_ETH` in `wrangler.toml`; keep `src/config.ts` in step.
- One claim a day per verified email across GitHub and X: the fingerprints of
  every verified email on the account are held in `email_claims`, all or none
  in one atomic statement right after the account's, and given back with it.
  A GitHub account with too many emails to check them all is refused, never
  checked in part. X joins only with
  `X_REQUEST_EMAIL="true"` (X refuses the sign-in if its app's email setting
  is off); keep `SITE.xRequestsEmail` the same, a test checks it. A GitHub email read that fails must fail the sign-in, not skip the
  check.
- One ENS claim a day per signing wallet, on top of one per name: the signer's
  fingerprint is held in `signer_claims` the same way. Refuse only after a good
  signature, never at the challenge, which takes anyone's address.
- Known gaps, don't make them worse: one person with GitHub and X accounts
  that share no verified email (or an X account that gives none), plus .eth
  names in separate wallets, can claim once with each, and viem's nonce manager is per worker
  instance, so very busy bursts may need a retry or a queue.

**Privacy promise**
- D1 stores only `fingerprint` (HMAC of provider and account id) and
  `claimed_at`, deleted after 24 hours, the same two columns in
  `email_claims` for the HMAC of each of a GitHub or X sign-in's normalized
  verified emails (one claim a day per email; never the email itself) and in
  `signer_claims` for the HMAC of the wallet that signed in with ENS (never
  the address, and hashed under its own label so it can't match a wallet mark
  in `daily_marks`), plus `daily_counts` and
  `hourly_payouts`, which hold counts per day or hour and nothing about who,
  `payout_totals`, one row with the all-time number of payouts and their ETH,
  `visitor_counts`, which holds today's counts under a day-salted HMAC of the
  IP and nothing else, `daily_marks`, which holds today's keyed hashes of
  paid wallets and used ENS nonces with the day and nothing
  else, and `faucet_balance`, the faucet wallet's own last balance. Never add a column, log line, KV entry or analytics event that
  holds a wallet address, ENS name, username, email, signer or tx hash, or
  anything that links an account to a wallet.
- Analytics stay cookieless, with no consent banner (the owner's rule):
  Cloudflare Web Analytics for page views, and the `FUNNEL` Analytics Engine
  dataset (`worker/src/events.ts`) for sign-in and claim steps, holding only
  the step, method and `ok` or fixed error word. No country (with the exact
  time it would say too much), and a claim's point never gets a method.
  Don't add
  GA4, Zaraz tags or any analytics that sets a cookie. See
  `docs/analytics.md`.
- Logs are the fixed words in `LogEvent` only. RPC errors can quote the
  address, so they are never logged.
- Claimants' wallet addresses travel only in POST bodies, never in URLs or
  query strings. The faucet's own public address is the exception: the
  stats read its sends from Etherscan and the page links it there.
- Rate-limit keys are HMACs of the IP, never the IP. Workers invocation logs
  stay off in `wrangler.toml`.
- If a change touches what is stored or shown to people about privacy, update
  `PrivacySection.tsx`, `docs/backend.md` and the privacy tests together.

**Hot wallet**
- The faucet key is a hot wallet: keep only a few days of drops in it and top
  it up from a separate wallet the worker never sees. Never reuse it on
  mainnet or for anything else.
- If the key may have leaked, rotate `FAUCET_PRIVATE_KEY` and move the funds
  first, then investigate.

**RPC (Infura)**
- Expect RPC calls to fail or time out. Map failures to the fixed error codes
  (`payout_failed`, `ens_unavailable`, `bad_recipient`) with a 502 or 400,
  give the person a retry, and never leave a reservation behind.
- Sepolia for payouts, mainnet only for ENS reads. Never send on mainnet.
- Mainnet clients keep `ccipRead: false` and a short timeout, so a name or a
  signature can't make the worker fetch from a URL someone else chose.

**D1 migrations**
- Schema changes are new numbered files in `worker/migrations/`
  (`0002_….sql`). Never edit a migration that has shipped. Migrations run on
  every deploy, so make them additive and safe to run against live data, and
  test them with the SQLite store in `worker/test/`.

## React and UI practices

- Build with bestax components first; that's the point of the site. Reach for
  custom CSS in `src/index.css` only when bestax can't do it, and prefer
  Bulma variables over hard-coded colors so both color modes work.
- Function components and hooks only. Keep effects for syncing with the
  outside world, clean up timers and listeners, and give list items stable
  keys (not array indexes when rows can change).
- Keep backend calls behind `FaucetClient` so components stay testable and
  storyable.
- Never render HTML from a server or URL value (`dangerouslySetInnerHTML`).
  External links use `target="_blank" rel="noopener"`, and bestax links go
  through `withUtm()`.
- Accessibility: every input has a label, every icon-only button has an
  `aria-label`, status and error messages are announced (`role="status"` or
  `role="alert"`), everything works by keyboard, and text meets WCAG AA
  contrast in both color modes. Check the claim flow with the keyboard
  before asking for review.

## Dependencies

- Add a dependency only when it earns its place, and say why in the PR.
  Prefer viem and bestax over new libraries for the same job.
- Commit `package-lock.json` with every dependency change and keep CI on
  `npm ci`. Run `npm audit` and look at what a new package pulls in.
- Pin tool versions that deploy (as `WRANGLER_VERSION` is) and bump them on
  purpose, in their own PR.

## Things agents must not do

- Merge PRs, push to `main`, or change repo, Cloudflare or GitHub settings.
- Read, print, set or rotate secrets, or run `wrangler deploy` or
  `wrangler d1 … --remote` by hand. Deploys happen only through CI on merge.
- Send transactions from the faucet wallet.
