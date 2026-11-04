CREATE TABLE IF NOT EXISTS prowlarr_indexers (
  tracker_id INTEGER NOT NULL,
  prowlarr_id INTEGER NOT NULL,
  PRIMARY KEY (tracker_id, prowlarr_id),
  FOREIGN KEY (tracker_id) REFERENCES trackers (id) ON DELETE CASCADE
);

