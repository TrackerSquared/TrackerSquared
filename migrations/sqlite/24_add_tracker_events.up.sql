CREATE TABLE tracker_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  tracker_slug TEXT NOT NULL,
  kind TEXT NOT NULL,
  source TEXT NOT NULL,
  state TEXT NOT NULL CHECK (state IN ('scheduled', 'active', 'ended')),
  starts_at DATETIME NOT NULL,
  ends_at DATETIME NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (tracker_slug) REFERENCES trackers (slug) ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX idx_tracker_events_state_ends_at ON tracker_events (state, ends_at);

CREATE UNIQUE INDEX idx_tracker_events_one_active ON tracker_events (tracker_slug, kind)
WHERE
  state = 'active';
