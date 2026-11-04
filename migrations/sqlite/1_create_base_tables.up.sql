CREATE TABLE IF NOT EXISTS trackers (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  url TEXT NOT NULL UNIQUE,
  platform TEXT NOT NULL CHECK (platform IN ('unit3d', 'gazelle', 'custom')),
  join_date DATETIME,
  is_active BOOLEAN NOT NULL DEFAULT 1,
  last_sync DATETIME,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS credentials (
  tracker_id INTEGER PRIMARY KEY,
  username TEXT,
  password_enc TEXT,
  api_key_enc TEXT,
  cookies_enc TEXT,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (tracker_id) REFERENCES trackers (id) ON DELETE CASCADE
);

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

CREATE TABLE IF NOT EXISTS data_points (
  tracker_id INTEGER NOT NULL,
  timestamp DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  upload INTEGER NOT NULL,
  download INTEGER NOT NULL,
  bonus_points INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (tracker_id, timestamp),
  FOREIGN KEY (tracker_id) REFERENCES trackers (id) ON DELETE CASCADE
);
