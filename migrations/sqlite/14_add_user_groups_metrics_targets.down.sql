CREATE TABLE IF NOT EXISTS user_groups (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  tracker_id INTEGER NOT NULL,
  name TEXT NOT NULL,
  rank_order INTEGER NOT NULL DEFAULT 0,
  min_upload INTEGER NOT NULL DEFAULT 0,
  min_download INTEGER NOT NULL DEFAULT 0,
  min_ratio REAL NOT NULL DEFAULT 0,
  min_account_age_days INTEGER NOT NULL DEFAULT 0,
  min_seed_time_seconds INTEGER NOT NULL DEFAULT 0,
  min_seed_size INTEGER NOT NULL DEFAULT 0,
  min_uploads_count INTEGER NOT NULL DEFAULT 0,
  FOREIGN KEY (tracker_id) REFERENCES trackers (id) ON DELETE CASCADE,
  UNIQUE (tracker_id, name)
);

DROP TABLE user_group_events;
DROP TABLE tracker_custom_metrics;
DROP TABLE targets;
