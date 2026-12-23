# Open questions

From the faucet plan. The scaffold uses a placeholder for each, all set in
`src/config.ts` or noted below, so changing an answer is a one-line edit.

| Question | Placeholder in the scaffold |
| --- | --- |
| Domain: a subdomain of bestax.io, or its own name? | None. Nothing is deployed. |
| Daily cap | 250 ETH a day, 100 claims at 2.5 ETH (`DAILY_CAP_ETH`, `SITE.dailyCapEth`). Drop size is settled at 2.5 ETH (Dec 22, 2026; it was 1). |
| Launch with X sign-in? It costs per sign-in on X's pay-per-use API | Built; hidden until `X_CLIENT_ID` and `X_CLIENT_SECRET` are set |
| Where the worker runs | Cloudflare Workers + D1 (`wrangler.toml`); nothing deployed |
| Add the finished page to bestax-templates as a faucet starter? | Not done |
| Donate-back address | Settled Dec 13, 2026: the faucet wallet's own public address from `/api/stats`, shown in the send-back note, the success pop-up and the footer |
