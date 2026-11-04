ALTER TABLE trackers
ADD COLUMN abbr TEXT;

UPDATE trackers
SET
  abbr = 'sp'
WHERE
  url LIKE '%seedpool%';

UPDATE trackers
SET
  abbr = 'red'
WHERE
  url LIKE '%redacted%';

UPDATE trackers
SET
  abbr = 'ops'
WHERE
  url LIKE '%orpheus%';

UPDATE trackers
SET
  abbr = 'blu'
WHERE
  url LIKE '%blutopia%';

UPDATE trackers
SET
  abbr = 'lst'
WHERE
  url LIKE '%lst.gg%';

UPDATE trackers
SET
  abbr = 'ant'
WHERE
  url LIKE '%anthelion%';

UPDATE trackers
SET
  abbr = 'rf'
WHERE
  url LIKE '%retroflix%';

UPDATE trackers
SET
  abbr = 'mam'
WHERE
  url LIKE '%myanonamouse%';

UPDATE trackers
SET
  abbr = 'tl'
WHERE
  url LIKE '%torrentleech%';

UPDATE trackers
SET
  abbr = 'hdt'
WHERE
  url LIKE '%hd-torrents%';

CREATE UNIQUE INDEX IF NOT EXISTS idx_trackers_abbr ON trackers (abbr);

ALTER TABLE trackers
DROP COLUMN slug;
