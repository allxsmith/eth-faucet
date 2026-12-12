# Open questions

From the faucet plan. The scaffold uses a placeholder for each, all set in
`src/config.ts` or noted below, so changing an answer is a one-line edit.

| Question | Placeholder in the scaffold |
| --- | --- |
| Domain: a subdomain of bestax.io, or its own name? | None. Nothing is deployed. |
| Drop size and daily cap | 1 ETH per claim, 250 ETH a day (`SITE.dropEth`, `SITE.dailyCapEth`) |
| Captcha only, or proof-of-work as well? | An empty "verify" box in the claim card |
| Where the PoWFaucet server runs | None. Demo mode until `VITE_FAUCET_API_URL` is set |
| Add the finished page to bestax-templates as a faucet starter? | Not done |
| Donate-back address | Empty (`SITE.donateAddress`); the footer says it is coming |
