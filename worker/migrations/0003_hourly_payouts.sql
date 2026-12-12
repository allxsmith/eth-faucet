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

-- daily_counts (0002) also takes the bucket 'stats_reads' from here on: how
-- many times a day the public stats read the chain (the faucet's balance and
-- its recent payouts). A count, nothing about who.
