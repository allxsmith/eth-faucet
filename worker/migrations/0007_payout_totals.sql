-- Everything the faucet has paid out since it opened, one row, for the page's
-- all-time numbers.
--
-- payouts, eth: how many payouts there were before `through_hour`, and how
--   much ETH they sent, together.
-- through_hour: the UTC hour number (Unix seconds / 3600) this row covers up
--   to, not including that hour. Payouts from then on are still counted in
--   `hourly_payouts`, so the all-time total is this row plus those hours. The
--   hourly cron moves old hours in here before it deletes them.
--
-- Two sums only. There is no fingerprint, account, address, tx hash, IP or
-- anything else about a person here.
CREATE TABLE IF NOT EXISTS payout_totals (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  payouts INTEGER NOT NULL,
  eth REAL NOT NULL,
  through_hour INTEGER NOT NULL
);

-- Where the count starts: the faucet wallet's sends on Sepolia before
-- Dec 29, 2026, 00:00 UTC (hour 499584), read from Etherscan. 49 sends,
-- 110.5 ETH, less 3 test sends of 1 ETH (nonces 0, 1 and 3) that went back to
-- the faucet itself or to the wallet that funds it: 46 payouts, 107.5 ETH.
-- Claims after that hour are in `hourly_payouts` whichever version of the
-- worker paid them, so none is missed or counted twice around the deploy.
INSERT INTO payout_totals (id, payouts, eth, through_hour) VALUES (1, 46, 107.5, 499584)
  ON CONFLICT(id) DO NOTHING;
