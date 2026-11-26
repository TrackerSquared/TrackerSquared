CREATE INDEX IF NOT EXISTS idx_data_points_upload ON data_points (tracker_slug, timestamp)
WHERE
  upload IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_data_points_download ON data_points (tracker_slug, timestamp)
WHERE
  download IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_data_points_bonus_points ON data_points (tracker_slug, timestamp)
WHERE
  bonus_points IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_data_points_seeding ON data_points (tracker_slug, timestamp)
WHERE
  seeding IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_data_points_seedsize ON data_points (tracker_slug, timestamp)
WHERE
  seedsize IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_data_points_uploads ON data_points (tracker_slug, timestamp)
WHERE
  uploads IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_data_points_snatched ON data_points (tracker_slug, timestamp)
WHERE
  snatched IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_data_points_tokens ON data_points (tracker_slug, timestamp)
WHERE
  tokens IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_data_points_required_ratio ON data_points (tracker_slug, timestamp)
WHERE
  required_ratio IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_data_points_average_seedtime ON data_points (tracker_slug, timestamp)
WHERE
  average_seedtime IS NOT NULL;
