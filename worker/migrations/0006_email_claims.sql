-- One row per verified email that claimed through GitHub or X in the last 24
-- hours, so the same email can't claim twice a day by signing in with both.
--
-- fingerprint: HMAC-SHA256 of "email:<normalized email>" keyed with
--   FINGERPRINT_SECRET. Not reversible without that secret. The same email
--   gives the same fingerprint from GitHub and from X.
-- claimed_at: Unix seconds of the claim.
--
-- There is deliberately no column for the email, a wallet address, an
-- account, a provider or a tx hash. Rows older than 24 hours are deleted by
-- the hourly cron and are ignored by every query before then. Additive: a new
-- table, so it is safe to run against live data.
CREATE TABLE IF NOT EXISTS email_claims (
  fingerprint TEXT PRIMARY KEY,
  claimed_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS email_claims_claimed_at ON email_claims (claimed_at);
