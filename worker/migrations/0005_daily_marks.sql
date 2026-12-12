-- One-use marks for the current UTC day:
--
-- - 'wallet': a wallet that got a payout today, so it gets one a day.
-- - 'claim-ip': a connection (IPv4 address or IPv6 /48) that claimed today,
--   so it claims once a day.
-- - 'ens-nonce': an ENS signing request that was already used, so it can't
--   be replayed.
--
-- mark: HMAC-SHA256(FINGERPRINT_SECRET, "<kind>:<day>:<value>"). The day is
--   part of the hash, so the same wallet or connection gets a new, unlinkable
--   value every day. Neither the wallet address nor the IP is stored.
-- day: the UTC day number (Unix seconds / 86400) the mark counts for.
--
-- There is deliberately no time, account, fingerprint or row order here
-- (WITHOUT ROWID keeps rows in mark order, not the order they were added), so
-- a wallet or connection mark can't be matched to a claim in `claims` or to
-- each other. The hourly cron deletes every day before today.
CREATE TABLE IF NOT EXISTS daily_marks (
  mark TEXT PRIMARY KEY,
  day INTEGER NOT NULL
) WITHOUT ROWID;

CREATE INDEX IF NOT EXISTS daily_marks_day ON daily_marks (day);
