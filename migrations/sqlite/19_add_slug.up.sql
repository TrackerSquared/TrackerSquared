ALTER TABLE trackers
ADD COLUMN slug TEXT COLLATE NOCASE;

UPDATE trackers
SET
  slug = 'seedpool'
WHERE
  url LIKE '%seedpool%';

UPDATE trackers
SET
  slug = 'redacted'
WHERE
  url LIKE '%redacted%';

UPDATE trackers
SET
  slug = 'orpheus'
WHERE
  url LIKE '%orpheus%';

UPDATE trackers
SET
  slug = 'blutopia'
WHERE
  url LIKE '%blutopia%';

UPDATE trackers
SET
  slug = 'lst'
WHERE
  url LIKE '%lst.gg%';

UPDATE trackers
SET
  slug = 'anthelion'
WHERE
  url LIKE '%anthelion%';

UPDATE trackers
SET
  slug = 'retroflix'
WHERE
  url LIKE '%retroflix%';

UPDATE trackers
SET
  slug = 'myanonamouse'
WHERE
  url LIKE '%myanonamouse%';

UPDATE trackers
SET
  slug = 'torrentleech'
WHERE
  url LIKE '%torrentleech%';

UPDATE trackers
SET
  slug = 'hd-torrents'
WHERE
  url LIKE '%hd-torrents%';

CREATE UNIQUE INDEX IF NOT EXISTS idx_trackers_slug ON trackers (slug);

DROP INDEX idx_trackers_abbr;

ALTER TABLE trackers
DROP COLUMN abbr;
