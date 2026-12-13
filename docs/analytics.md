# Analytics

The site has no cookies and no consent banner, and analytics must keep it
that way. Two Cloudflare tools do the counting; neither sets a cookie or
keeps an IP.

## Page views and visits: Cloudflare Web Analytics

Cloudflare adds its beacon (`static.cloudflareinsights.com/beacon.min.js`) to
the HTML it serves for cosmicwhale.dev ("automatic setup" for the zone), so
the repo holds no snippet. It counts page views, visits, referrers, pages,
countries, devices and Core Web Vitals.

- See it in the Cloudflare dashboard: **Analytics & Logs > Web Analytics >
  cosmicwhale.dev**.
- The setting lives in the dashboard (Web Analytics > Manage site), not in
  the repo. "Enable" counts everyone; "Enable, excluding visitor data in the
  EU" leaves EU, UK and Swiss visitors out.
- The site sends no Content-Security-Policy, so nothing blocks the beacon. If
  one is added later, allow `https://static.cloudflareinsights.com` in
  `script-src` and `https://cloudflareinsights.com` plus `'self'` in
  `connect-src` (the beacon reports to `/cdn-cgi/rum` on the site).

## Sign-in and claim funnel: Workers Analytics Engine

The worker writes one data point per sign-in or claim request to the
`cosmic_whale_funnel` dataset (binding `FUNNEL` in `wrangler.toml`, code in
`worker/src/events.ts`). Page loads, `/api/status` and `/api/stats` aren't
counted; Web Analytics covers page views.

| Column | Holds |
| --- | --- |
| `index1`, `blob1` | Step: `signin_start`, `signin_finish`, `ens_challenge`, `ens_verify`, `claim` |
| `blob2` | Method: `github`, `x`, `ens`, or `-` for a claim |
| `blob3` | `ok`, or the fixed error word the page gets (`not-paid`, `cooldown`, `faucet_empty` …) |
| `double1` | Always 1 |

Never an IP, cookie, country, account id, username, email, fingerprint, ENS
name, wallet or tx hash. `worker/test/app.test.ts` ("privacy" and "funnel
counts") checks this. Every point has an exact time, so on a quiet day a
sign-in's point could be lined up with the next transfer on-chain to show
which way (GitHub, X or ENS) that wallet signed in. The Privacy section says
so. That is also why there is no country: country plus method plus time
would say too much. Web Analytics already counts countries for page views.
A claim's point leaves out the method.

Analytics Engine is free on Workers Free (100,000 data points written and
10,000 queries a day) and keeps data for 3 months. Over the free limit,
writes are dropped and the faucet carries on.

### Reading it

Analytics Engine has no dashboard page of its own. Query it with SQL:

1. Make an API token (My Profile > API Tokens > Create Token > Custom)
   with **Account > Account Analytics > Read** only.
2. Run a query (keep the token out of the repo and shell history):

```bash
curl "https://api.cloudflare.com/client/v4/accounts/$ACCOUNT_ID/analytics_engine/sql" \
  -H "Authorization: Bearer $CF_ANALYTICS_TOKEN" \
  --data "SELECT blob1 AS step, blob2 AS method, blob3 AS outcome,
                 SUM(_sample_interval * double1) AS requests
          FROM cosmic_whale_funnel
          WHERE timestamp > NOW() - INTERVAL '7' DAY
          GROUP BY step, method, outcome
          ORDER BY step, requests DESC"
```

Other useful queries:

- Claims per day: `SELECT toStartOfDay(timestamp) AS day, SUM(_sample_interval * double1) AS claims FROM cosmic_whale_funnel WHERE blob1 = 'claim' AND blob3 = 'ok' GROUP BY day ORDER BY day`
- Why sign-ins fail: `SELECT blob2 AS method, blob3 AS outcome, SUM(_sample_interval * double1) AS n FROM cosmic_whale_funnel WHERE blob1 IN ('signin_finish', 'ens_verify') AND blob3 != 'ok' GROUP BY method, outcome ORDER BY n DESC`
- Sign-in to claim, last 30 days: `SELECT blob1 AS step, SUM(_sample_interval * double1) AS ok FROM cosmic_whale_funnel WHERE blob3 = 'ok' AND timestamp > NOW() - INTERVAL '30' DAY GROUP BY step`

For charts, Grafana's ClickHouse data source can point at the same SQL API
(Cloudflare's docs: Analytics Engine > Querying from Grafana).

## Not used: Zaraz and GA4

Zaraz is Cloudflare's tag manager. It stores nothing itself; it would only be
useful to send events on to a tool like Google Analytics 4, which sets
cookies and needs consent in the EU. Leave it off unless that changes.
