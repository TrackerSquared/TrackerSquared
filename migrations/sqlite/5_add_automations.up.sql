CREATE TABLE IF NOT EXISTS automations (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  enabled BOOLEAN NOT NULL DEFAULT 1,
  cooldown_seconds INTEGER NOT NULL DEFAULT 86400,
  triggers TEXT NOT NULL,
  actions TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS automations_trackers (
  tracker_id INTEGER NOT NULL,
  automation_id INTEGER NOT NULL,
  last_triggered DATETIME NOT NULL,
  PRIMARY KEY (tracker_id, automation_id),
  FOREIGN KEY (tracker_id) REFERENCES trackers (id) ON DELETE CASCADE,
  FOREIGN KEY (automation_id) REFERENCES automations (id) ON DELETE CASCADE
);
