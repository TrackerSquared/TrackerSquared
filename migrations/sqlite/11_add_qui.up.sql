CREATE TABLE IF NOT EXISTS qui_trackers (
  tracker_id INTEGER NOT NULL,
  tracker_urls TEXT NOT NULL,
  sync_metrics TEXT NOT NULL,
  PRIMARY KEY (tracker_id),
  FOREIGN KEY (tracker_id) REFERENCES trackers (id) ON DELETE CASCADE
);

