ALTER TABLE trackers
RENAME TO trackers_slug;

CREATE TABLE trackers (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  url TEXT NOT NULL UNIQUE,
  join_date DATETIME,
  is_active BOOLEAN NOT NULL DEFAULT 1,
  last_sync DATETIME,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  slug TEXT COLLATE NOCASE
);

INSERT INTO
  trackers (
    id,
    name,
    url,
    join_date,
    is_active,
    last_sync,
    created_at,
    updated_at,
    slug
  )
SELECT
  ROW_NUMBER() OVER (
    ORDER BY
      created_at,
      slug
  ),
  name,
  url,
  join_date,
  is_active,
  last_sync,
  created_at,
  updated_at,
  slug
FROM
  trackers_slug;

CREATE UNIQUE INDEX idx_trackers_slug ON trackers (slug);

CREATE TABLE credentials_old (
  tracker_id INTEGER PRIMARY KEY,
  username TEXT,
  password_enc TEXT,
  api_key_enc TEXT,
  cookies_enc TEXT,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (tracker_id) REFERENCES trackers (id) ON DELETE CASCADE
);

INSERT INTO
  credentials_old (
    tracker_id,
    username,
    password_enc,
    api_key_enc,
    cookies_enc,
    created_at,
    updated_at
  )
SELECT
  t.id,
  c.username,
  c.password_enc,
  c.api_key_enc,
  c.cookies_enc,
  c.created_at,
  c.updated_at
FROM
  credentials c
  JOIN trackers t ON t.slug = c.tracker_slug;

DROP TABLE credentials;

ALTER TABLE credentials_old
RENAME TO credentials;

CREATE TABLE prowlarr_indexers_old (
  tracker_id INTEGER NOT NULL,
  prowlarr_id INTEGER NOT NULL,
  PRIMARY KEY (tracker_id, prowlarr_id),
  FOREIGN KEY (tracker_id) REFERENCES trackers (id) ON DELETE CASCADE
);

INSERT INTO
  prowlarr_indexers_old (tracker_id, prowlarr_id)
SELECT
  t.id,
  p.prowlarr_id
FROM
  prowlarr_indexers p
  JOIN trackers t ON t.slug = p.tracker_slug;

DROP TABLE prowlarr_indexers;

ALTER TABLE prowlarr_indexers_old
RENAME TO prowlarr_indexers;

CREATE TABLE automations_trackers_old (
  tracker_id INTEGER NOT NULL,
  automation_id INTEGER NOT NULL,
  last_triggered DATETIME NOT NULL,
  PRIMARY KEY (tracker_id, automation_id),
  FOREIGN KEY (tracker_id) REFERENCES trackers (id) ON DELETE CASCADE,
  FOREIGN KEY (automation_id) REFERENCES automations (id) ON DELETE CASCADE
);

INSERT INTO
  automations_trackers_old (tracker_id, automation_id, last_triggered)
SELECT
  t.id,
  a.automation_id,
  a.last_triggered
FROM
  automations_trackers a
  JOIN trackers t ON t.slug = a.tracker_slug;

DROP TABLE automations_trackers;

ALTER TABLE automations_trackers_old
RENAME TO automations_trackers;

CREATE TABLE qui_trackers_old (
  tracker_id INTEGER NOT NULL,
  tracker_urls TEXT NOT NULL,
  sync_metrics TEXT NOT NULL,
  PRIMARY KEY (tracker_id),
  FOREIGN KEY (tracker_id) REFERENCES trackers (id) ON DELETE CASCADE
);

INSERT INTO
  qui_trackers_old (tracker_id, tracker_urls, sync_metrics)
SELECT
  t.id,
  q.tracker_urls,
  q.sync_metrics
FROM
  qui_trackers q
  JOIN trackers t ON t.slug = q.tracker_slug;

DROP TABLE qui_trackers;

ALTER TABLE qui_trackers_old
RENAME TO qui_trackers;

CREATE TABLE user_group_events_old (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  tracker_id INTEGER NOT NULL,
  from_group TEXT,
  to_group TEXT NOT NULL,
  event_type TEXT NOT NULL,
  timestamp DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (tracker_id) REFERENCES trackers (id) ON DELETE CASCADE
);

INSERT INTO
  user_group_events_old (
    id,
    tracker_id,
    from_group,
    to_group,
    event_type,
    timestamp
  )
SELECT
  g.id,
  t.id,
  g.from_group,
  g.to_group,
  g.event_type,
  g.timestamp
FROM
  user_group_events g
  JOIN trackers t ON t.slug = g.tracker_slug;

UPDATE sqlite_sequence
SET
  seq = (
    SELECT
      seq
    FROM
      sqlite_sequence
    WHERE
      name = 'user_group_events'
  )
WHERE
  name = 'user_group_events_old'
  AND EXISTS (
    SELECT
      1
    FROM
      sqlite_sequence
    WHERE
      name = 'user_group_events'
  );

DROP TABLE user_group_events;

ALTER TABLE user_group_events_old
RENAME TO user_group_events;

CREATE TABLE tracker_custom_metrics_old (
  tracker_id INTEGER NOT NULL,
  metric_key TEXT NOT NULL,
  value TEXT NOT NULL,
  type TEXT NOT NULL,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (tracker_id, metric_key),
  FOREIGN KEY (tracker_id) REFERENCES trackers (id) ON DELETE CASCADE
);

INSERT INTO
  tracker_custom_metrics_old (tracker_id, metric_key, value, type, updated_at)
SELECT
  t.id,
  m.metric_key,
  m.value,
  m.type,
  m.updated_at
FROM
  tracker_custom_metrics m
  JOIN trackers t ON t.slug = m.tracker_slug;

DROP TABLE tracker_custom_metrics;

ALTER TABLE tracker_custom_metrics_old
RENAME TO tracker_custom_metrics;

CREATE TABLE targets_old (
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

INSERT INTO
  targets_old (
    id,
    tracker_id,
    target_type,
    target_ref,
    operator,
    target_value,
    is_completed,
    achieved_at,
    created_at
  )
SELECT
  g.id,
  t.id,
  g.target_type,
  g.target_ref,
  g.operator,
  g.target_value,
  g.is_completed,
  g.achieved_at,
  g.created_at
FROM
  targets g
  JOIN trackers t ON t.slug = g.tracker_slug;

UPDATE sqlite_sequence
SET
  seq = (
    SELECT
      seq
    FROM
      sqlite_sequence
    WHERE
      name = 'targets'
  )
WHERE
  name = 'targets_old'
  AND EXISTS (
    SELECT
      1
    FROM
      sqlite_sequence
    WHERE
      name = 'targets'
  );

DROP TABLE targets;

ALTER TABLE targets_old
RENAME TO targets;

CREATE TABLE notifications_old (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  tracker_id INTEGER,
  type TEXT NOT NULL,
  title TEXT NOT NULL,
  message TEXT NOT NULL,
  actions TEXT NOT NULL DEFAULT '[]',
  is_read BOOLEAN NOT NULL DEFAULT 0,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  duplication_key TEXT,
  FOREIGN KEY (tracker_id) REFERENCES trackers (id) ON DELETE CASCADE
);

INSERT INTO
  notifications_old (
    id,
    tracker_id,
    type,
    title,
    message,
    actions,
    is_read,
    created_at,
    duplication_key
  )
SELECT
  n.id,
  t.id,
  n.type,
  n.title,
  n.message,
  n.actions,
  n.is_read,
  n.created_at,
  CASE
    WHEN n.duplication_key LIKE 'joindate:%:%'
    AND t.id IS NOT NULL THEN 'joindate:' || t.id || substr(
      n.duplication_key,
      10 + instr(substr(n.duplication_key, 10), ':') - 1
    )
    ELSE n.duplication_key
  END
FROM
  notifications n
  LEFT JOIN trackers t ON t.slug = n.tracker_slug
WHERE
  n.tracker_slug IS NULL
  OR t.id IS NOT NULL;

UPDATE sqlite_sequence
SET
  seq = (
    SELECT
      seq
    FROM
      sqlite_sequence
    WHERE
      name = 'notifications'
  )
WHERE
  name = 'notifications_old'
  AND EXISTS (
    SELECT
      1
    FROM
      sqlite_sequence
    WHERE
      name = 'notifications'
  );

DROP TABLE notifications;

ALTER TABLE notifications_old
RENAME TO notifications;

CREATE TABLE tracker_sources_old (
  tracker_id INTEGER NOT NULL,
  source TEXT NOT NULL CHECK (source IN ('api', 'qui', 'userscript')),
  frequency INTEGER NOT NULL DEFAULT 3600,
  PRIMARY KEY (tracker_id, source),
  FOREIGN KEY (tracker_id) REFERENCES trackers (id) ON DELETE CASCADE
);

INSERT INTO
  tracker_sources_old (tracker_id, source, frequency)
SELECT
  t.id,
  s.source,
  s.frequency
FROM
  tracker_sources s
  JOIN trackers t ON t.slug = s.tracker_slug;

DROP TABLE tracker_sources;

ALTER TABLE tracker_sources_old
RENAME TO tracker_sources;

CREATE TABLE data_points_old (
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
  data_points_old (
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
  t.id,
  d.timestamp,
  d.source,
  d.upload,
  d.download,
  d.bonus_points,
  d.seeding,
  d.seedsize,
  d.uploads,
  d.snatched,
  d.tokens,
  d.required_ratio,
  d.average_seedtime
FROM
  data_points d
  JOIN trackers t ON t.slug = d.tracker_slug;

DROP TABLE data_points;

ALTER TABLE data_points_old
RENAME TO data_points;

CREATE TABLE api_keys_old (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  key_hash TEXT NOT NULL UNIQUE,
  prefix TEXT NOT NULL,
  scope TEXT NOT NULL,
  tracker_slug TEXT,
  device TEXT,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  last_used_at DATETIME,
  used_count INTEGER NOT NULL DEFAULT 0,
  FOREIGN KEY (tracker_slug) REFERENCES trackers (slug) ON DELETE CASCADE
);

INSERT INTO
  api_keys_old (
    id,
    name,
    key_hash,
    prefix,
    scope,
    tracker_slug,
    device,
    created_at,
    last_used_at,
    used_count
  )
SELECT
  id,
  name,
  key_hash,
  prefix,
  scope,
  tracker_slug,
  device,
  created_at,
  last_used_at,
  used_count
FROM
  api_keys;

UPDATE sqlite_sequence
SET
  seq = (
    SELECT
      seq
    FROM
      sqlite_sequence
    WHERE
      name = 'api_keys'
  )
WHERE
  name = 'api_keys_old'
  AND EXISTS (
    SELECT
      1
    FROM
      sqlite_sequence
    WHERE
      name = 'api_keys'
  );

DROP TABLE api_keys;

ALTER TABLE api_keys_old
RENAME TO api_keys;

DELETE FROM scheduled_jobs
WHERE
  json_extract(payload, '$.tracker_slug') IS NOT NULL
  AND json_extract(payload, '$.tracker_slug') NOT IN (
    SELECT
      slug
    FROM
      trackers
  );

UPDATE scheduled_jobs
SET
  payload = json_set(
    json_remove(payload, '$.tracker_slug'),
    '$.tracker_id',
    CAST(t.id AS TEXT)
  )
FROM
  trackers t
WHERE
  t.slug = json_extract(scheduled_jobs.payload, '$.tracker_slug');

UPDATE automations
SET
  actions = (
    SELECT
      json_group_array(
        json(
          CASE
            WHEN t.id IS NOT NULL THEN json_set(
              json_remove(a.value, '$.action_payload.tracker_slug'),
              '$.action_payload.tracker_id',
              CAST(t.id AS TEXT)
            )
            ELSE a.value
          END
        )
      )
    FROM
      json_each(automations.actions) a
      LEFT JOIN trackers t ON t.slug = json_extract(a.value, '$.action_payload.tracker_slug')
  )
WHERE
  json_type(actions) = 'array';

UPDATE notifications
SET
  actions = (
    SELECT
      json_group_array(
        json(
          CASE
            WHEN t.id IS NOT NULL THEN json_set(
              json_remove(a.value, '$.action.action_payload.tracker_slug'),
              '$.action.action_payload.tracker_id',
              CAST(t.id AS TEXT)
            )
            ELSE a.value
          END
        )
      )
    FROM
      json_each(notifications.actions) a
      LEFT JOIN trackers t ON t.slug = json_extract(a.value, '$.action.action_payload.tracker_slug')
  )
WHERE
  json_type(actions) = 'array';

DROP TABLE trackers_slug;

CREATE INDEX idx_data_points_tracker_source_timestamp ON data_points (tracker_id, source, timestamp);

CREATE INDEX idx_data_points_timestamp ON data_points (timestamp);

CREATE INDEX idx_user_group_events_tracker_timestamp ON user_group_events (tracker_id, timestamp);

CREATE INDEX idx_notifications_is_read_created_at ON notifications (is_read, created_at);

CREATE INDEX idx_notifications_tracker_id ON notifications (tracker_id);

CREATE UNIQUE INDEX idx_notifications_duplication_key ON notifications (duplication_key);

CREATE INDEX idx_targets_tracker_id ON targets (tracker_id);

CREATE INDEX idx_automations_trackers_automation_id ON automations_trackers (automation_id);
