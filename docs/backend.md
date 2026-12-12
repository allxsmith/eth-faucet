# Backend

The page in this repo is only the front end. Sending ETH is the job of a
[PoWFaucet](https://github.com/pk910/PoWFaucet) server, which is **not set up
yet**. Until it is, the page runs in demo mode: the claim card says so, and
`src/api/faucet.ts` returns a made-up transaction hash without sending anything.

## Plan

- **Engine:** PoWFaucet (AGPL-3.0). It holds the hot wallet, queues payouts and
  has the abuse modules. Any changes to the PoWFaucet server must be published
  under the AGPL.
- **Wallets:** most of the Sepolia ETH stays in a vault contract. PoWFaucet's
  `ethRefillContract` setting tops up a small hot wallet when it runs low.
  A breach costs at most the hot balance.
- **Keys:** the hot wallet key goes in the `FAUCET_ETH_WALLET_KEY` environment
  variable on the server, never in PoWFaucet's config file and never in this
  repo.
- **RPC:** `ethRpcHost` points at Infura, Alchemy or an own Sepolia node.
- **Front end link:** set `VITE_FAUCET_API_URL` to the PoWFaucet server. nginx
  in front of PoWFaucet forwards `/api` and `/pow`, with `corsAllowOrigin` set
  to this page's domain.
- **Abuse limits** (PoWFaucet modules): `faucet-outflow` (daily cap),
  `recurring-limits` (one claim per address and IP per 24 hours), `captcha`,
  `ipinfo` (block VPN and hosting IPs), `ethinfo` (refuse rich wallets and
  contracts), `faucet-balance` (shrink drops as the vault runs down),
  `concurrency-limit`.

## What the front end still needs

1. A `FaucetClient` in `src/api/faucet.ts` that talks to PoWFaucet's `/api`
   and `/pow` websocket. The API is not documented as public, so read the
   `faucet-client` source and pin a PoWFaucet version.
2. The captcha or proof-of-work widget in the claim card's placeholder box.
3. Real numbers for the stats, chart and recent-claims table, from PoWFaucet
   endpoints if it has them, otherwise from the faucet address's transactions
   on the Etherscan API, cached server-side (the Etherscan key stays on the
   server).
4. Watching the transaction receipt for the "Confirmed" tag in the modal.

## Never commit

Wallet private keys or seed phrases, RPC or Etherscan API keys, captcha
secrets, or anything else that spends or unlocks funds. `.gitignore` blocks
`.env` files, and only `VITE_` variables reach the browser.
