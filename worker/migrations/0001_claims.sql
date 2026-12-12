-- One row per X or GitHub account that claimed in the last 24 hours.
--
-- fingerprint: HMAC-SHA256 of "provider:account id" keyed with
--   FINGERPRINT_SECRET. Not reversible without that secret.
-- claimed_at: Unix seconds of the claim.
--
-- There is deliberately no column for a wallet address, username, email,
-- token or transaction hash. Rows older than 24 hours are deleted by the
-- hourly cron and are ignored by every query before then.
CREATE TABLE IF NOT EXISTS claims (
  fingerprint TEXT PRIMARY KEY,
  claimed_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS claims_claimed_at ON claims (claimed_at);
