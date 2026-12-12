-- Payouts per hour, for the page's activity charts (ETH per day, claims by
-- weekday and hour).
--
-- hour: the UTC hour number (Unix seconds / 3600).
-- payouts: how many payouts went out in that hour.
-- eth: how much ETH they sent, together.
--
-- Counts only, like daily_counts. There is no fingerprint, account, address,
-- tx hash, IP or anything else about a person here. The hourly cron deletes
-- hours more than 31 days old.
CREATE TABLE IF NOT EXISTS hourly_payouts (
  hour INTEGER PRIMARY KEY,
  payouts INTEGER NOT NULL,
  eth REAL NOT NULL
);

-- The faucet wallet's last known Sepolia balance, one row, shared by every
-- Cloudflare location so the public stats read it over RPC at most once per
-- 5 minutes for the whole site (the Infura budget).
--
-- read_at: Unix seconds of the last read that was started.
-- balance_wei: the balance it found, as a decimal string; null until one works.
--
-- The faucet's own balance only. Nothing about a person or another wallet.
CREATE TABLE IF NOT EXISTS faucet_balance (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  read_at INTEGER NOT NULL,
  balance_wei TEXT
);
