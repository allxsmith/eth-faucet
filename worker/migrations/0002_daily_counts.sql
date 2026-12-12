-- Daily counters that cap spending and the ENS share of the faucet.
--
-- bucket: a fixed name, one of 'x_lookups' (billed X account lookups),
--   'ens_checks' (mainnet ENS lookups) and 'ens_claims' (claims made with an
--   ENS sign-in).
-- day: the UTC day number (Unix seconds / 86400).
-- count: how many happened that day.
--
-- Counts only. There is no fingerprint, account, address, IP or anything
-- else about a person here. The hourly cron deletes days before yesterday.
CREATE TABLE IF NOT EXISTS daily_counts (
  bucket TEXT NOT NULL,
  day INTEGER NOT NULL,
  count INTEGER NOT NULL,
  PRIMARY KEY (bucket, day)
);
