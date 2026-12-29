-- One row per wallet that signed in with ENS and claimed in the last 24
-- hours, so a wallet that owns several .eth names gets one claim a day, not
-- one per name.
--
-- fingerprint: HMAC-SHA256 of "ens-signer:<signing wallet address>" keyed
--   with FINGERPRINT_SECRET. Not reversible without that secret. It's the
--   wallet that proved it owns the name, not the wallet that got the ETH, and
--   it's hashed under its own label, so it never equals a wallet mark in
--   `daily_marks`, even when the two are the same wallet.
-- claimed_at: Unix seconds of the claim.
--
-- There is deliberately no column for the address, the ENS name, the
-- receiving wallet, an account or a tx hash. Rows older than 24 hours are
-- deleted by the hourly cron and are ignored by every query before then.
-- Additive: a new table, so it is safe to run against live data.
CREATE TABLE IF NOT EXISTS signer_claims (
  fingerprint TEXT PRIMARY KEY,
  claimed_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS signer_claims_claimed_at ON signer_claims (claimed_at);
