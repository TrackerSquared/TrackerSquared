ALTER TABLE data_points RENAME TO _data_points_old;

CREATE TABLE data_points (
  tracker_id INTEGER NOT NULL,
  timestamp DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  upload INTEGER NOT NULL,
  download INTEGER NOT NULL,
  bonus_points INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (tracker_id, timestamp),
  FOREIGN KEY (tracker_id) REFERENCES trackers (id) ON DELETE CASCADE
);

INSERT INTO data_points (tracker_id, timestamp, upload, download, bonus_points)
SELECT tracker_id, timestamp, upload, download, COALESCE(bonus_points, 0)
FROM _data_points_old;

DROP TABLE _data_points_old;
