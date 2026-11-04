CREATE TABLE IF NOT EXISTS tracker_sources (
  tracker_id INTEGER NOT NULL,
  source TEXT NOT NULL CHECK (source IN ('api', 'qui', 'userscript')),
  frequency INTEGER NOT NULL DEFAULT 3600,
  PRIMARY KEY (tracker_id, source),
  FOREIGN KEY (tracker_id) REFERENCES trackers (id) ON DELETE CASCADE
);

ALTER TABLE trackers
DROP COLUMN sync_mode;

ALTER TABLE trackers
DROP COLUMN sync_frequency_seconds;

CREATE TABLE data_points_new (
  tracker_id INTEGER NOT NULL,
  timestamp DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  source TEXT NOT NULL CHECK (source IN ('api', 'qui', 'userscript')),
  upload INTEGER,
  download INTEGER,
  bonus_points REAL,
  seeding INTEGER,
  seedsize INTEGER,
  uploads INTEGER,
  snatched INTEGER,
  tokens INTEGER,
  required_ratio REAL,
  average_seedtime INTEGER,
  PRIMARY KEY (tracker_id, timestamp, source),
  FOREIGN KEY (tracker_id) REFERENCES trackers (id) ON DELETE CASCADE
);

INSERT INTO
  data_points_new (
    tracker_id,
    timestamp,
    source,
    upload,
    download,
    bonus_points,
    seeding,
    seedsize,
    uploads,
    snatched,
    tokens,
    required_ratio,
    average_seedtime
  )
SELECT
  tracker_id,
  timestamp,
  CASE
    WHEN provider = 'qui' THEN 'qui'
    WHEN channel = 'userscript' THEN 'userscript'
    ELSE 'api'
  END,
  upload,
  download,
  bonus_points,
  seeding,
  seedsize,
  uploads,
  snatched,
  tokens,
  required_ratio,
  average_seedtime
FROM
  data_points;

DROP TABLE data_points;

ALTER TABLE data_points_new
RENAME TO data_points;

CREATE INDEX IF NOT EXISTS idx_data_points_tracker_source_timestamp ON data_points (tracker_id, source, timestamp);

CREATE INDEX IF NOT EXISTS idx_data_points_timestamp ON data_points (timestamp);
