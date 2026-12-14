# Open questions

From the faucet plan. The scaffold uses a placeholder for each, all set in
`src/config.ts` or noted below, so changing an answer is a one-line edit.

| Question | Placeholder in the scaffold |
| --- | --- |
| Domain: a subdomain of bestax.io, or its own name? | None. Nothing is deployed. |
| Daily cap | Settled Dec 12, 2026: 72 ETH a day (72 claims at 1 ETH, ENS share 7), so 39,697 Sepolia ETH lasts about 18 months (`DAILY_CAP_ETH`, `SITE.dailyCapEth`). Drop size is settled at 1 ETH. |
| Launch with X sign-in? It costs per sign-in on X's pay-per-use API | Built; hidden until `X_CLIENT_ID` and `X_CLIENT_SECRET` are set |
| Where the worker runs | Cloudflare Workers + D1 (`wrangler.toml`); nothing deployed |
| Add the finished page to bestax-templates as a faucet starter? | Not done |
| Donate-back address | Settled Dec 13, 2026: the faucet wallet's own public address from `/api/stats`, shown in the send-back note, the success pop-up and the footer |
