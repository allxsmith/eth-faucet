# Backend

The faucet API is a small [Cloudflare Worker](https://developers.cloudflare.com/workers/)
in `worker/`. The same worker serves the built site from `dist/`, so the page
and `/api` share one origin and its cookies. It replaces the earlier PoWFaucet
plan: instead of proof-of-work, people prove a paid or owned identity.

Until it is deployed the page runs in demo mode: sign-in is pretend and no ETH
is sent.

## How a claim works

1. **Verify.** One of:
   - **GitHub Pro.** OAuth with the `read:user user:email` scopes. The worker reads
     `plan.name` from `GET /user` and accepts `pro` (and the older paid
     personal plans `micro`, `small`, `medium`, `large`; change with
     `GITHUB_PAID_PLANS`). It also reads the account's emails from
     `GET /user/emails` and uses every one GitHub marks verified (see "One
     claim a day per email" below). If that read fails the sign-in fails and
     can be retried, so the email check can't be dodged by breaking it.
   - **X Premium.** OAuth 2.0 with PKCE and the `users.read tweet.read` scopes
     (plus `users.email` with `X_REQUEST_EMAIL="true"`, which also adds
     `confirmed_email` to the fields, on the same billed read). The
     worker reads `GET /2/users/me?user.fields=subscription_type,verified_type,created_at`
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

   Before any of these, a sign-in from a network in `BLOCKED_ASNS` or from Tor
   (`BLOCK_TOR`) is refused (`/?auth=network`). X and ENS sign-in also need a
   Turnstile token with the `signin` action, because each try costs an X
   lookup or mainnet reads: X sends it as `?human=` on
   `/api/auth/x/start` (`/?auth=human` when it fails, `/?auth=busy` when
   Cloudflare doesn't answer), ENS as `turnstileToken` in the challenge body
   (`human_check_failed`). GitHub costs nothing per try and skips it. After a GitHub or X account
   passes, its `created_at` (from the same lookup, no extra call) must be at
   least `MIN_ACCOUNT_AGE_DAYS` old (`/?auth=too-new`); the date isn't kept.
   ENS names get no age check: no single mainnet read gives a name's
   registration date (it needs event logs or an indexer).
2. **Fingerprint.** The worker computes
   `HMAC-SHA256(FINGERPRINT_SECRET, "<provider>:<account id or ENS name>")`.
   If that fingerprint claimed in the last 24 hours, it says so and stops.
   For a GitHub or X sign-in that gave verified emails, it also computes an
   email fingerprint for each, `HMAC-SHA256(FINGERPRINT_SECRET,
   "email:<normalized email>")`, and stops with `/?auth=email-cooldown` if any
   of them claimed in the last 24 hours through either provider. For an ENS
   sign-in it computes the signing wallet's fingerprint,
   `HMAC-SHA256(FINGERPRINT_SECRET, "ens-signer:<address>")`, and stops with
   `ens_signer_cooldown` if that wallet claimed through ENS in the last 24
   hours, with this name or another.
3. **Session.** Otherwise it sets a signed, HttpOnly cookie that holds the
   provider, the fingerprint, the email fingerprints or the signing wallet's
   fingerprint when there are any, and a 15-minute expiry. Nothing is stored.
4. **Claim.** `POST /api/claim` with `{ "recipient": "0x… or name.eth" }`.
   The worker:
   - refuses everything while `FAUCET_PAUSED="true"` (`faucet_paused`);
   - refuses a browser that still holds a valid "already claimed" cookie
     (`browser_cooldown`, see below);
   - refuses networks in `BLOCKED_ASNS` and Tor (`network_blocked`), read
     from Cloudflare's `request.cf` for this request only;
   - checks the Cloudflare Turnstile token (`turnstileToken` in the body)
     with Turnstile's siteverify, sending only the secret and the token, not
     the IP, and requiring the `claim` action and this site's hostname
     (`human_check_failed`, `human_check_unavailable`). With
     `REQUIRE_TURNSTILE="true"` and a key missing it refuses every claim
     (`human_check_not_set_up`);
   - refuses while the faucet's last known balance is under one drop
     (`faucet_empty`);
   - resolves a `.eth` recipient on Ethereum mainnet (ENS names live there;
     the address it points to is then paid on Sepolia), with CCIP-Read off
     and a 5-second timeout. Each lookup takes one
     ENS check from the day's budget (`name_lookup_busy` when it's gone), and
     with no `MAINNET_RPC_URL` only `0x` addresses are accepted. The zero
     address is refused;
   - when `MIN_MAINNET_BALANCE_ETH` is above 0 (it's `"0"`, off, for now),
     reads the receiving wallet's mainnet balance, taking one wallet check
     from its own daily budget (`WALLET_DAILY_CHECKS`, `wallet_check_busy`),
     so a run on ENS checks can't stop claims, and refuses wallets holding less
     than `MIN_MAINNET_BALANCE_ETH` (`wallet_needs_mainnet_eth`) or when the
     read fails (`wallet_check_unavailable`). The balance isn't kept;
   - takes ENS's own daily share for an ENS session (below);
   - takes today's mark for the receiving wallet (`wallet_cooldown` if it was
     already paid today);
   - then, in one SQL statement, records the fingerprint and time if the
     account has no claim in the last 24 hours and fewer than
     `DAILY_CAP_ETH / DROP_ETH` claims of anyone fall in that window;
   - then, when the session holds email fingerprints, records all of them and
     the time in `email_claims`, in one statement, if none of them has a claim
     in the last 24 hours. If any has, none is recorded (`email_cooldown`), and
     the account's claim and the wallet mark are given back;
   - then, for an ENS session, records the signing wallet's fingerprint and the
     time in `signer_claims`, in one statement, if that wallet has no ENS claim
     in the last 24 hours (`ens_signer_cooldown` otherwise, and the name's
     claim, the wallet mark and the ENS share are given back).

   Then it sends `DROP_ETH` from the hot wallet and returns the tx hash to the
   browser. Before signing, the prepared transaction must need no more than
   `MAX_PAYOUT_GAS` gas (default 60,000) and pay no more than `MAX_FEE_GWEI`
   per gas (default 50). A recipient that needs more gas (a contract that
   burns gas when it's paid) gets `recipient_needs_too_much_gas`; fees above
   the ceiling give `network_fees_high`. Both happen before anything is sent,
   so the claim is given back. If any step refuses, a store write fails, or the node clearly
   refuses the send, everything taken so far is given back. The session
   cookie is cleared after a claim, and an "already claimed" cookie is set
   for 24 hours.

   Sending signs the transaction first, so its hash is known before it goes
   out, and the broadcast is never retried by the transport. If the node
   clearly refused it, the record is removed and the person can try again
   (`payout_failed`). If the answer was lost (a timeout, an internal error, a
   dropped connection), the worker sends the same signed bytes again and then
   looks the hash up. If it still can't tell, the record stays, so the account
   can't be paid twice, and the person sees `payout_unconfirmed`.

### One claim a day per email

The same person can hold a GitHub Pro account and an X Premium account.
GitHub and X sign-ins that share a verified email get one claim between them
in any 24 hours, whichever comes first.

- GitHub: every verified email from `GET /user/emails` (scope `user:email`),
  not only the primary one, so an X account on a second email of the same
  GitHub account still counts as the same person. GitHub's own
  `users.noreply.github.com` addresses are left out: they get no mail, so no
  X account can be on one. An account with no verified email signs in without
  the email check: GitHub Pro accounts almost always have one, and turning
  people away for it would cost more than the rare double claim.
- A GitHub account with more than 30 verified emails (`MAX_VERIFIED_EMAILS`),
  or 100 or more emails of any kind (a full page of GitHub's list), can't sign
  in (`/?auth=too-many-emails`). The fingerprints ride in the session cookie,
  which browsers cap at 4 KB, and checking only some would let a second email
  hide behind a pile of others.
- A claim holds all of the account's email fingerprints or none of them, in
  one SQL statement, and gives all of them back if the payout isn't sent. That
  is what makes it work in both orders: after a GitHub claim every email on
  the account is held, and after an X claim the GitHub sign-in finds the one
  email X gave.
- X: `confirmed_email` from the same `GET /2/users/me` read (scope
  `users.email`), only with `X_REQUEST_EMAIL="true"`. X refuses the whole
  sign-in when the app asks for that scope without its "Request email from
  users" setting on; that setting has been on since Dec 13, 2026, and
  `X_REQUEST_EMAIL` is `"true"` (docs/deploy.md). If X
  gives no email, the sign-in goes on without the email check.
- ENS: no email, so ENS claims are unchanged.
- The email is normalized first so one inbox counts once: trimmed, lower
  case, `+tag` dropped, and for Gmail dots dropped and `googlemail.com` read
  as `gmail.com`.
- Only `HMAC-SHA256(FINGERPRINT_SECRET, "email:<normalized email>")` and the
  claim time are kept, one row per email, in table `email_claims`
  (`worker/migrations/0006_email_claims.sql`), and the cron deletes rows
  after 24 hours. The emails themselves are read in memory and dropped; they
  aren't stored, logged or put in a cookie. Email rows don't count toward the
  daily cap.
- Known gaps, accepted: GitHub and X accounts that share no verified email
  still get a claim each, and so do ones where the shared email was taken off the
  GitHub account first. Two names for one inbox outside Gmail (proton.me and
  pm.me, icloud.com and me.com) count as two emails. An X account that gives
  no email skips the check, and ENS still adds a claim of its own.
- The email rows and the account's row share a claim time, so whoever holds
  the D1 data could pair an account fingerprint with its email fingerprints,
  see how many emails it has, and line that time up with a transfer on-chain.
  The rows themselves say nothing about the wallet. The Privacy section says
  so.
- A session opened before every email was checked holds only the one it had
  then, until it expires (15 minutes at most).

### One ENS claim a day per signing wallet

Each .eth name is an account of its own, with its own 24-hour cooldown. So a
wallet that owns several names would get a claim for each. An ENS claim
therefore also holds the wallet that signed: one ENS claim per signing wallet
in any 24 hours, on top of one per name.

- The signing wallet is the one that proved it owns the name, which can be a
  different wallet from the one that gets the ETH.
- Only `HMAC-SHA256(FINGERPRINT_SECRET, "ens-signer:<address>")` and the claim
  time are kept, in table `signer_claims`
  (`worker/migrations/0008_signer_claims.sql`), and the cron deletes rows after
  24 hours. It's held in its own atomic statement at claim time, so two names
  in one wallet can't both pass at the same moment, given back when the payout
  isn't sent and kept when the outcome is unknown.
- It can't be matched to the receiving-wallet marks. Those are hashed under
  another label with the day inside, and carry no time, so the two differ even
  when someone claims to the wallet they signed with, and nothing in either
  row leads to the other.
- The refusal comes only after a good signature, at verify. The challenge step
  takes any address, so refusing there would tell anyone whether a wallet had
  claimed.
- Signer rows don't count toward the daily cap or ENS's daily share, which
  stays as it was.
- Known gaps, accepted: names held in separate wallets still get a claim each,
  and so does a name moved to another wallet before it has claimed. The signer
  row and the name's row share a claim time, so whoever holds the D1 data
  could pair the two fingerprints and line the time up with a transfer
  on-chain, as they already could with the name's row. Who owns a name is
  public anyway. A session
  opened before this shipped has no signer fingerprint and skips the check
  until it expires (15 minutes at most).

### Once a day per wallet and browser

Besides the account's own 24-hour cooldown, a payout is refused when the
receiving wallet was already paid today (UTC). That is a row in table
`daily_marks` (`worker/migrations/0005_daily_marks.sql`): just
`HMAC-SHA256(FINGERPRINT_SECRET, "<kind>:<day>:<value>")` and the day number.
There is no time and no account, and the table has no row order
(`WITHOUT ROWID`), so a mark can't be matched to a claim. Because the day is
inside the hash, today's marks can't be matched to yesterday's.

This limit runs per UTC day, not a rolling 24 hours: a rolling window would
need a stored time next to each mark. So a wallet paid at 23:50 UTC can be
paid again ten minutes later. The account cooldown is still a rolling 24
hours.

There is deliberately no payout limit per IP address. Phone carriers, offices
and campuses put many people behind one IPv4 address, and one person's claim
would lock out everyone else on it for the day. The per-visitor sign-in
budgets (`X_LOOKUPS_PER_VISITOR`, `ENS_CHECKS_PER_VISITOR`) and the
per-minute rate limit still count by IP, but they only limit sign-in tries,
never a payout.

After a payout the worker also sets `__Host-cwf_claimed`, a signed, HttpOnly,
Secure, SameSite=Lax cookie that holds only the time it runs out, 24 hours
later. While it's valid, that browser can't claim again, and GitHub, X and
ENS sign-in stop before they start (`/?auth=browser`, or 429
`browser_cooldown` for ENS), so no X lookup or ENS check is spent on it. It's
a hint, not the gate: clearing cookies gets past it, and the server-side checks above are what
actually stop a second payout.

### Pause switch

`FAUCET_PAUSED="true"` (wrangler.toml, or Cloudflare dashboard > Workers >
cosmic-whale-faucet > Settings > Variables for a faster stop) turns off every
sign-in and payout. `/api/status` says `paused: true` and the page shows a
"paused for maintenance" notice; GitHub and X come back with
`/?auth=paused`, the ENS challenge and claims return 503 `faucet_paused`.
Nothing is counted or spent while paused. A deploy puts the wrangler.toml
value back.

### Paused when the faucet is empty

When the last known balance (read at most every 5 minutes, as for the stats)
is under one drop plus 0.01 ETH for gas, sign-in stops before any billed or RPC-heavy step: GitHub
and X send people back with `/?auth=empty`, the ENS challenge returns 503
`faucet_empty`, and so does a claim. No X lookup or ENS check is spent on a
claim that can't be paid. If the balance can't be read, sign-in carries on.

An hourly cron deletes rows older than 24 hours, daily counts from before
yesterday, per-visitor counts and daily marks from before today, and hourly
payout totals older than 31 days, once they're added to the all-time totals.

## Live stats

`GET /api/stats` feeds the page's stats, charts and recent claims. It's public,
reads no cookie and is the same for everyone, so it's cached for 5 minutes
(`STATS_MAX_AGE`) in Cloudflare's edge cache under one key, query strings
ignored. A payout clears that copy in the location where it was claimed, so
the claimer sees the new totals, and the page asks with `cache: 'no-store'` so the
browser never serves an old copy. A cache miss counts toward the visitor's
rate limit (`AUTH_RATE_LIMITER`, 429 past it) and reads D1 and Etherscan.
The balance is read over RPC at most once per 5 minutes for the whole site
(`BALANCE_MAX_AGE`): one request wins the turn in table `faucet_balance`, and
the rest reuse the balance it saved, so the Infura cost doesn't grow with
traffic or locations.

| Number | Source |
| --- | --- |
| Faucet balance | `eth_getBalance` on `SEPOLIA_RPC_URL` for the wallet's public address (worked out from `FAUCET_PRIVATE_KEY`), at most once per 5 minutes, kept in `faucet_balance` |
| Paid out and claims, all time | `payout_totals` plus the `hourly_payouts` hours it doesn't cover yet (see "All-time totals" below) |
| Claimed and left in the last 24 hours | `claims` rows inside the window, against `DAILY_CAP_ETH` |
| ENS share left today | `daily_counts` `ens_claims`, against `ENS_DAILY_CAP_ETH` (null when ENS sign-in is off) |
| ETH per day, payouts by weekday and hour | `hourly_payouts` (last 30 days, UTC) |
| Recent payouts | Etherscan's API (V2, chain 11155111, `action=txlist`) with the `ETHERSCAN_API_KEY` secret: the faucet address's latest 500 transactions, keeping its last 20 sends |

If the RPC or Etherscan doesn't answer in 5 seconds, that field comes back
`null`, the page says it couldn't load, and the rest still shows. When the
payouts failed in a way that soon passes (busy, slow or dropped), that answer
is cached for only 30 seconds (`STATS_RETRY_AGE`), so the table comes back soon
after Etherscan does. A missing key, a refused key or a used-up day keeps the
usual 5 minutes. Failures log fixed words:
`stats_balance_failed` for the balance, and for the payouts one that says what
went wrong:

| Log word | What happened |
| --- | --- |
| `stats_payouts_no_key` | `ETHERSCAN_API_KEY` isn't set |
| `stats_payouts_refused` | Etherscan doesn't accept the key, or the plan doesn't cover the call |
| `stats_payouts_rate_limited` | Too many calls at once (the free plan allows 3 a second) |
| `stats_payouts_daily_limit` | The day's 100,000 free calls are used up |
| `stats_payouts_timeout` | No answer in 5 seconds |
| `stats_payouts_bad_body` | It answered, but not in the documented shape |
| `stats_payouts_crowded` | The latest 500 transactions were all sent to the faucet, so its own payouts are further back |
| `stats_payouts_failed` | Anything else: a server error, a redirect or a dropped connection |

Etherscan only takes its key in the query string, so the request URL is a
secret: it's never logged, returned or put in an error, redirects aren't
followed, and Workers traces, which would record it, are off in
`wrangler.toml`. Etherscan sees a request from the worker for the faucet's own
address, nothing about a visitor.

One read is one call. The 5-minute edge cache makes that about 288 a day for a
Cloudflare location that's busy around the clock, and at most about ten times
that while the 30-second copies are in use, far under 100,000. The
payouts aren't shared through D1 like the balance, because that would store
wallet addresses and transaction hashes.

Etherscan lists only mined transactions, so a new payout isn't in the table
straight away. For 2 minutes after any claim (`STATS_SETTLE_SECONDS`) the stats
are cached for only 30 seconds, so it shows within a minute or two where it was
claimed, and within about 5 minutes elsewhere. The claimer gets the transaction
link straight away in the claim card.

Etherscan's free plan is for personal, non-commercial use, and it asks for a
visible "Powered by Etherscan.io APIs" credit wherever its data shows. The
table carries it (`RecentClaims.tsx`): keep it there. If the site ever starts
making money or is run for a company, it needs a paid plan or another source.

### All-time totals

The ETH paid out and the number of claims since the faucet opened are one row
in table `payout_totals` (`worker/migrations/0007_payout_totals.sql`), plus
every hour in `hourly_payouts` from its `through_hour` on. `hourly_payouts`
keeps 31 days, so before the cron deletes an hour it adds it to the row and
moves `through_hour` past it, in one statement. Running it twice adds nothing,
and if it fails the hours stay for the next run. No extra call to Etherscan or
the RPC.

- **Where it starts.** The migration sets the row to 46 payouts and 107.5 ETH:
  the wallet's 49 sends (110.5 ETH) before Dec 29, 2026, 00:00 UTC, read from
  Etherscan, less 3 test sends of 1 ETH from the first days (nonces 0, 1 and
  3) that went back to the faucet or to the wallet that funds it. Claims from
  that hour on come from `hourly_payouts`, which every version of the worker
  already writes, so none is missed or counted twice around the deploy. That
  holds as long as the migration runs by Jan 28, 2027, before those hours
  turn 31 days old.
- **What counts.** Each payout the node accepted, at the amount sent, so a new
  `DROP_ETH` doesn't change what came before. A send the node refused isn't
  counted. A claim to the faucet's own address is left out of the totals and
  the charts, because the ETH never left. ETH sent back to the faucet doesn't
  lower the total.
- **What it can get wrong.** A payout whose answer was lost (`payout_unconfirmed`)
  isn't counted even if it went out, nor one whose D1 write failed. A send
  that the node accepted but that failed once mined (a contract that turns ETH
  away) is counted, as in the charts. Rare either way.
- **If it can't be read**, the page says "Unavailable" for both numbers and
  the log says `stats_totals_failed`. A new local database starts from the
  same 46.

The recent payouts are what any block explorer shows for the faucet address:
recipient, amount, time and hash, never which account or sign-in claimed.

## Privacy

What is stored, in D1, table `claims` (see `worker/migrations/0001_claims.sql`):
`fingerprint` and `claimed_at`. Nothing else. Table `email_claims`
(`worker/migrations/0006_email_claims.sql`) holds the same two columns for
the keyed hash of a GitHub or X sign-in's verified email, for 24 hours, so
one email gets one claim a day across both, one row for each verified email;
the emails themselves aren't kept. Table `signer_claims`
(`worker/migrations/0008_signer_claims.sql`) holds the same two columns for
the keyed hash of the wallet that signed in with ENS, for 24 hours, so one
wallet gets one ENS claim a day. There is no column for a wallet
address, ENS name, username, email, token, signer or transaction hash, and a
test fails if any of those turn up in the table or the logs.

Table `daily_counts` (`worker/migrations/0002_daily_counts.sql`) holds only
counts per UTC day: billed X lookups, ENS mainnet checks and ENS claims. No
row says anything about who.

Table `hourly_payouts` (`worker/migrations/0003_hourly_payouts.sql`) holds how
many payouts went out in each UTC hour and how much ETH, for the charts, kept
31 days. It's a total for everyone together, and coarser than what the chain
already shows for each send. No row says anything about who.

Table `payout_totals` (`worker/migrations/0007_payout_totals.sql`) is one row:
how many payouts there have been since the faucet opened, how much ETH they
sent, and the hour the row reaches. It's kept for good. Nothing about who, and
no wallet address or transaction hash.

Table `faucet_balance` (in `0003_hourly_payouts.sql`) is one row: the faucet wallet's own
last balance and when it was read. Nothing about a person or another wallet.

- Per-visitor rate limits are keyed on an HMAC of the IP with
  `FINGERPRINT_SECRET`, never the IP itself, and the limiter keeps the key
  for a minute at most.
- Table `visitor_counts` (`worker/migrations/0004_visitor_counts.sql`) holds,
  for today only, an HMAC of the day and the IPv4 address or IPv6 /48, a
  bucket (`x_lookups` or `ens_checks`) and a count. The day is inside the
  hash, so one day's rows can't be linked to the next, and nothing in it
  names an account, fingerprint, wallet or time. The cron deletes days before
  today within the hour after midnight UTC. Two limits on that promise: D1
  Time Travel keeps deleted rows restorable for its retention window, as it
  does for `claims`, and anyone holding `FINGERPRINT_SECRET` could work out
  an IPv4 address from its hash by trying them all.
- Workers invocation logs are off (`[observability.logs] invocation_logs =
  false`), so Cloudflare doesn't keep each request's IP and time in Workers
  Logs. The worker's own fixed-word logs still show up there.
- GitHub and X tokens are used once and dropped. So are the verified emails
  they return, after they're hashed.
- The ENS signer address lives only in a signed cookie in the person's own
  browser for the 10 minutes between "challenge" and "verify". After that
  only its keyed hash goes on, in the session cookie and, for 24 hours after a
  claim, in `signer_claims`. Each challenge
  carries a random nonce, and a verify stores a keyed hash of that nonce for
  the day in `daily_marks`, so a challenge works once.
- Table `daily_marks` holds, for today only, keyed hashes of the wallets paid
  and of the ENS challenge nonces used, each with the day number and nothing
  else. No IP is marked. See "Once a day per wallet and browser" above for
  why they can't be linked to an account. The same two limits as for
  `visitor_counts` apply: D1 Time Travel, and that whoever holds
  `FINGERPRINT_SECRET` could test whether a given wallet claimed today.
- The "already claimed" cookie holds only its own expiry, signed, in the
  person's browser. The page also keeps that expiry in localStorage
  (`cwf_claimed_until`). Both are hints: clearing them only gets as far as
  the account and wallet checks.
- The network number (ASN) and Tor flag Cloudflare attaches to a request are
  read in memory and dropped. GitHub and X account creation dates are read
  and dropped. When the mainnet balance check is on, the receiving wallet's
  mainnet balance is read through
  `MAINNET_RPC_URL` (the RPC provider sees the address, as it does for the
  payout) and dropped.
- Turnstile runs in the person's browser and Cloudflare handles it under its
  own privacy policy. The worker sends siteverify only the one-time token
  and the secret, never the IP.
- Logs carry fixed words only (`payout_failed`, `claim_cooldown` …), never
  ids, addresses or hashes. RPC errors aren't logged because they can quote
  the address.
- Wallet addresses only ever travel in POST bodies, never in URLs, so they
  don't show up in request logs.
- Visitor analytics are cookieless (see `docs/analytics.md`). Cloudflare
  Web Analytics counts page views and visits from a script Cloudflare adds to
  the page, with no cookie and no IP kept. The worker adds one Analytics
  Engine data point per sign-in or claim request (`worker/src/events.ts`,
  dataset `cosmic_whale_funnel`): the step, the method (GitHub, X or ENS)
  and `ok` or the fixed error word. No country. A claim's point has no
  method, but points carry exact times, so on a quiet day a sign-in's point
  could be lined up with a transfer to show which way that wallet signed in
  (never which account); the Privacy section says so. The privacy test
  checks that no id, email, wallet, ENS name, IP or hash reaches it.

What the site discloses it can't promise (see `src/components/PrivacySection.tsx`):
the on-chain transfer is public; for the length of one request the worker
holds the fingerprint and the address together in memory, so someone with
access to the server or to Cloudflare at that moment, or someone lining up
sign-in and transfer times, could connect them; whoever holds
`FINGERPRINT_SECRET` can test whether a given account, email or ENS signing
wallet claimed in the last 24 hours, or whether a given wallet got ETH today; and ENS
ownership is public, so claiming to the wallet that owns the
name ties them together on-chain. The page suggests a different address.

## Limits

| Setting | Where | Value now |
| --- | --- | --- |
| ETH per claim | `DROP_ETH` (wrangler.toml) and `SITE.dropEth` | 2.5 |
| ETH per 24 hours, everyone | `DAILY_CAP_ETH` and `SITE.dailyCapEth` | 250 (100 claims) |
| Claims per account | fixed | 1 per rolling 24 hours |
| Claims per verified email, GitHub and X together | `X_REQUEST_EMAIL` brings X in | 1 per rolling 24 hours, checked for every verified email on the account |
| Verified emails on a GitHub account | `MAX_VERIFIED_EMAILS` (`worker/src/providers.ts`) | at most 30 |
| ENS claims per signing wallet | fixed | 1 per rolling 24 hours, however many names it owns |
| Payouts per receiving wallet | fixed | 1 per UTC day |
| Claims per browser | `__Host-cwf_claimed` cookie and localStorage | 1 per 24 hours (a hint only) |
| Mainnet balance of the receiving wallet | `MIN_MAINNET_BALANCE_ETH` and `SITE.minMainnetBalanceEth` | off ("0"); "0.001" turns it back on |
| GitHub and X account age | `MIN_ACCOUNT_AGE_DAYS` and `SITE.minAccountAgeDays` | at least 30 days |
| Networks refused | `BLOCKED_ASNS`, `BLOCK_TOR` | cloud hosts, VPN-heavy hosts, Tor |
| Human check on claims and X and ENS sign-in | `REQUIRE_TURNSTILE`, `TURNSTILE_SITE_KEY`, `TURNSTILE_SECRET_KEY` | on; these pause until the keys are set |
| Gas per payout | `MAX_PAYOUT_GAS` | 60,000 |
| Fee per gas per payout | `MAX_FEE_GWEI` | 50 gwei |
| Emergency stop | `FAUCET_PAUSED` | "false" |
| Mainnet wallet checks per UTC day | `WALLET_DAILY_CHECKS` | 3000 (one read each) |
| Wallet checks per visitor per UTC day | `WALLET_CHECKS_PER_VISITOR` | 10 |
| ETH per UTC day through ENS sign-in | `ENS_DAILY_CAP_ETH` and `SITE.ensDailyCapEth` | 25 (10 claims) |
| Billed X lookups per UTC day | `X_DAILY_LOOKUPS` | 500 (about $5) |
| ENS mainnet checks per UTC day | `ENS_DAILY_CHECKS` | 3000 (each runs up to 3 reads) |
| X lookups per visitor per UTC day | `X_LOOKUPS_PER_VISITOR` | 5 |
| ENS checks per visitor per UTC day | `ENS_CHECKS_PER_VISITOR` | 40 (a sign-in takes 2) |
| Sign-in and claim requests per visitor (per IPv4 address or IPv6 /64) | `AUTH_RATE_LIMITER` in wrangler.toml | 20 a minute, per Cloudflare location |

Keep the worker vars and `src/config.ts` in step; the page shows the config
values. Setting `ENS_DAILY_CAP_ETH`, `X_DAILY_LOOKUPS`, `ENS_DAILY_CHECKS` or a
per-visitor limit to `"0"` switches that way in off.

Known gaps, fine for a start:

- Nonces: viem's nonce manager orders sends within one worker instance. Two
  instances sending at the same moment can clash; the losing claim fails,
  its record is removed and the person can retry. A Durable Object queue would
  fix this if it happens often.
- A claim whose send can't be confirmed either way stays used for 24 hours,
  even if the ETH never went out. Rare, and safer than paying twice.
- X has to be asked who the account is before the cooldown can be checked,
  so every X sign-in costs a lookup. The per-minute limit, the per-visitor
  daily share and the daily X budget bound that cost. Using up the whole day
  now takes about 100 visitors for X (500 / 5) and 75 for ENS checks
  (3000 / 40); someone with that many IPv4 addresses or IPv6 /48s can still
  lock X or ENS sign-in until the next UTC day. GitHub isn't affected. People
  behind one shared IP (an office, a campus, carrier-grade NAT) or one IPv6
  /48 share the per-visitor limits. An ENS challenge only starts when the
  visitor has two checks left, so a wallet never signs for a verify that
  would be refused.
- ENS's share runs per UTC day while the overall cap is a rolling 24 hours,
  so up to twice the ENS share can go out across midnight UTC, still inside
  the overall cap.
- One person can still claim more than once a day with GitHub and X accounts
  that share no verified email (or an X account that gives none), and with
  .eth names held in separate wallets. Accepted on Dec 29, 2026: nothing the
  providers or the chain show ties those together.
- No per-IP payout limit: one person with several accounts and wallets on one
  connection can claim once per account. The account cooldown, the wallet
  mark, Turnstile, account age, the daily cap and ENS's share still apply
  (and the mainnet balance check, when it's on).
- With the mainnet balance check off (for now), a fresh empty wallet can
  claim. The account cooldown, account age and the wallet mark still limit
  each account to one payout a day.
- The per-minute limit counts per Cloudflare location and is meant as a
  backstop; a rate-limiting rule in the Cloudflare dashboard (see
  `docs/deploy.md`) is stricter.
- The network list catches cloud servers and the big VPN hosts, not every
  VPN or residential proxy. AS 8075 (Microsoft) also covers some office
  networks; drop it from `BLOCKED_ASNS` if that bites. Cloudflare's Tor flag
  depends on its own IP data.
- When it's on, the mainnet balance check has its own budget, but someone with many IPs
  can still use up `WALLET_DAILY_CHECKS` (300 visitors at 10 each) and pause
  claims with `wallet_check_busy` until midnight UTC. Each check needs a
  signed-in session and a Turnstile token, so that's slow and costly to do.
- The mainnet balance check only shows that the wallet holds
  0.001 ETH now. The same ETH can be moved between wallets to pass for each,
  one wallet a day; account and wallet cooldowns still apply.
- GitHub Education gives students and teachers Pro for free; the API can't
  tell them from paying accounts.
- A 5-letter .eth name costs about $5 a year, less than GitHub Pro or X
  Premium, so ENS is the cheapest way in. ENS's smaller daily share caps what
  a pile of cheap names can take.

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
   - `ETHERSCAN_API_KEY` (free, for the recent claims table; see `docs/deploy.md`)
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
| `GET /api/auth/{github,x}/start` | Redirects to the provider's sign-in (X needs `?human=<Turnstile token>`) |
| `GET /api/auth/{github,x}/callback` | Checks the account, back to `/?auth=…#claim` |
| `POST /api/auth/ens/challenge` | `{ name, address, turnstileToken }` → `{ message }` to sign |
| `POST /api/auth/ens/verify` | `{ signature }` → starts a claim session |
| `POST /api/claim` | `{ recipient, turnstileToken }` → `{ txHash, amountEth }` |
| `POST /api/sign-out` | Ends the claim session (same-site only) |

POSTs must be JSON from the site's own origin.

Errors added for the limits: `rate_limited` and `ens_busy` (429, try later),
`ens_daily_cap` (429, ENS's share is gone for today), `wallet_cooldown`
(429, that wallet was paid today),
`browser_cooldown` (429, with `nextClaimAt`), `email_cooldown` (429, with
`nextClaimAt`), `ens_signer_cooldown` (429, with `nextClaimAt`: the wallet that
signed claimed in the last 24 hours, with this name or another), `name_lookup_busy` (429, today's
name lookups are used up), `network_blocked` (403), `human_check_failed`
(403), `human_check_unavailable` (502), `human_check_not_set_up` (503),
`wallet_needs_mainnet_eth` (403, with `minMainnetEth`), `wallet_check_busy`
(429), `wallet_check_unavailable` (502/503), `faucet_empty` (503), `faucet_paused`
(503), `recipient_needs_too_much_gas` (400), `network_fees_high` (503),
`payout_unconfirmed`
(502, the send may have gone out, so the claim is kept). A sign-in that hits a
limit comes back as `/?auth=busy&provider=…` (wait a minute),
`/?auth=limit&provider=…` (today's limit, for this visitor or everyone),
`/?auth=empty&provider=…` (the faucet is out of ETH),
`/?auth=network&provider=…` (VPN, Tor or cloud network),
`/?auth=too-new&provider=…` (account under `MIN_ACCOUNT_AGE_DAYS`),
`/?auth=email-cooldown&provider=…&next=…` (a verified email on the account
claimed in the last 24 hours),
`/?auth=too-many-emails&provider=github` (more emails than the check can
hold),
`/?auth=human&provider=x` (the human check didn't pass),
`/?auth=paused&provider=…` (the pause switch is on) or
`/?auth=browser&provider=…&next=…` (this browser claimed in the last 24
hours).

## Never commit

Wallet keys or seed phrases, RPC URLs with keys, OAuth client secrets, or the
fingerprint and session secrets. `.gitignore` blocks `.env` files and
`.dev.vars`, and only `VITE_` variables reach the browser.
