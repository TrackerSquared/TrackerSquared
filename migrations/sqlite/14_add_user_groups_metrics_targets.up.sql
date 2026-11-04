DROP TABLE IF EXISTS user_groups;

CREATE TABLE IF NOT EXISTS user_group_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  tracker_id INTEGER NOT NULL,
  from_group TEXT,
  to_group TEXT NOT NULL,
  event_type TEXT NOT NULL,
  timestamp DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (tracker_id) REFERENCES trackers (id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS tracker_custom_metrics (
  tracker_id INTEGER NOT NULL,
  metric_key TEXT NOT NULL,
  value TEXT NOT NULL,
  type TEXT NOT NULL,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (tracker_id, metric_key),
  FOREIGN KEY (tracker_id) REFERENCES trackers (id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS targets (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  tracker_id INTEGER NOT NULL,
  target_type TEXT NOT NULL,
  target_ref TEXT NOT NULL,
  operator TEXT,
  target_value TEXT,
  is_completed BOOLEAN NOT NULL DEFAULT 0,
  achieved_at DATETIME,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (tracker_id) REFERENCES trackers (id) ON DELETE CASCADE
);
