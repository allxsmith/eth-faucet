-- One-use marks for the current UTC day:
--
-- - 'wallet': a wallet that got a payout today, so it gets one a day.
-- - 'ens-nonce': an ENS signing request that was already used, so it can't
--   be replayed.
--
-- mark: HMAC-SHA256(FINGERPRINT_SECRET, "<kind>:<day>:<value>"). The day is
--   part of the hash, so the same wallet gets a new, unlinkable value every
--   day. The wallet address is not stored.
-- day: the UTC day number (Unix seconds / 86400) the mark counts for.
--
-- There is deliberately no time, account, fingerprint or row order here
-- (WITHOUT ROWID keeps rows in mark order, not the order they were added), so
-- a wallet mark can't be matched to a claim in `claims`. The hourly cron deletes every day before today.
CREATE TABLE IF NOT EXISTS daily_marks (
  mark TEXT PRIMARY KEY,
  day INTEGER NOT NULL
) WITHOUT ROWID;

CREATE INDEX IF NOT EXISTS daily_marks_day ON daily_marks (day);
