-- Per-visitor daily counts, so one visitor can't use up a whole day's X or
-- ENS budget (see daily_counts).
--
-- visitor: HMAC-SHA256(FINGERPRINT_SECRET, "visitor:<day>:<IPv4 address or
--   IPv6 /64>"). The day is part of the hash, so the same visitor gets a new,
--   unlinkable value every day. The IP itself is never stored.
-- bucket: 'x_lookups' or 'ens_checks'.
-- day: the UTC day number (Unix seconds / 86400).
-- count: how many that visitor used that day.
--
-- Nothing here names an account, fingerprint, wallet or time of day, so it
-- can't be joined to the claims table. The hourly cron deletes every day
-- before today.
CREATE TABLE IF NOT EXISTS visitor_counts (
  visitor TEXT NOT NULL,
  bucket TEXT NOT NULL,
  day INTEGER NOT NULL,
  count INTEGER NOT NULL,
  PRIMARY KEY (visitor, bucket, day)
);
