ALTER TABLE trackers
ADD COLUMN sync_frequency_seconds INTEGER NOT NULL DEFAULT 3600;

ALTER TABLE trackers
ADD COLUMN sync_mode TEXT NOT NULL DEFAULT 'api';

UPDATE trackers
SET
  sync_mode = CASE
    WHEN EXISTS (
      SELECT
        1
      FROM
        tracker_sources s
      WHERE
        s.tracker_id = trackers.id
        AND s.source = 'api'
    ) THEN 'api'
    ELSE 'manual'
  END,
  sync_frequency_seconds = COALESCE(
    (
      SELECT
        s.frequency
      FROM
        tracker_sources s
      WHERE
        s.tracker_id = trackers.id
        AND s.source = 'api'
    ),
    3600
  );

DROP TABLE IF EXISTS tracker_sources;

CREATE TABLE data_points_old (
  tracker_id INTEGER NOT NULL,
  timestamp DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  upload INTEGER,
  download INTEGER,
  bonus_points REAL,
  seeding INTEGER,
  seedsize INTEGER,
  uploads INTEGER,
  snatched INTEGER,
  tokens INTEGER,
  required_ratio REAL,
  channel TEXT NOT NULL DEFAULT 'api',
  provider TEXT NOT NULL DEFAULT 'tracker',
  average_seedtime INTEGER,
  PRIMARY KEY (tracker_id, timestamp),
  FOREIGN KEY (tracker_id) REFERENCES trackers (id) ON DELETE CASCADE
);

INSERT
OR IGNORE INTO data_points_old (
  tracker_id,
  timestamp,
  upload,
  download,
  bonus_points,
  seeding,
  seedsize,
  uploads,
  snatched,
  tokens,
  required_ratio,
  channel,
  provider,
  average_seedtime
)
SELECT
  tracker_id,
  timestamp,
  upload,
  download,
  bonus_points,
  seeding,
  seedsize,
  uploads,
  snatched,
  tokens,
  required_ratio,
  CASE
    WHEN source = 'userscript' THEN 'userscript'
    ELSE 'api'
  END,
  CASE
    WHEN source = 'qui' THEN 'qui'
    ELSE 'tracker'
  END,
  average_seedtime
FROM
  data_points
ORDER BY
  CASE source
    WHEN 'api' THEN 0
    WHEN 'userscript' THEN 1
    ELSE 2
  END;

DROP TABLE data_points;

ALTER TABLE data_points_old
RENAME TO data_points;

CREATE INDEX IF NOT EXISTS idx_data_points_tracker_channel_timestamp ON data_points (tracker_id, channel, timestamp);

CREATE INDEX IF NOT EXISTS idx_data_points_timestamp ON data_points (timestamp);
