ALTER TABLE trackers
DROP COLUMN platform;

ALTER TABLE trackers
ADD COLUMN abbr TEXT COLLATE NOCASE;

UPDATE trackers
SET
  abbr = 'SP'
WHERE
  url LIKE '%seedpool%';

UPDATE trackers
SET
  abbr = 'RED'
WHERE
  url LIKE '%redacted%';

UPDATE trackers
SET
  abbr = 'OPS'
WHERE
  url LIKE '%orpheus%';

UPDATE trackers
SET
  abbr = 'BLU'
WHERE
  url LIKE '%blutopia%';

UPDATE trackers
SET
  abbr = 'LST'
WHERE
  url LIKE '%lst.gg%';

UPDATE trackers
SET
  abbr = 'ANT'
WHERE
  url LIKE '%anthelion%';

UPDATE trackers
SET
  abbr = 'RF'
WHERE
  url LIKE '%retroflix%';

UPDATE trackers
SET
  abbr = 'MAM'
WHERE
  url LIKE '%myanonamouse%';

UPDATE trackers
SET
  abbr = 'TRK_' || id
WHERE
  abbr IS NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_trackers_abbr ON trackers (abbr);
