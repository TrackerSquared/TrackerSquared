ALTER TABLE trackers
RENAME TO trackers_old;

CREATE TABLE trackers (
  slug TEXT PRIMARY KEY NOT NULL,
  name TEXT NOT NULL,
  url TEXT NOT NULL UNIQUE,
  join_date DATETIME,
  is_active BOOLEAN NOT NULL DEFAULT 1,
  last_sync DATETIME,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

INSERT INTO
  trackers (
    slug,
    name,
    url,
    join_date,
    is_active,
    last_sync,
    created_at,
    updated_at
  )
SELECT
  slug,
  name,
  url,
  join_date,
  is_active,
  last_sync,
  created_at,
  updated_at
FROM
  trackers_old;

CREATE TABLE credentials_new (
  tracker_slug TEXT PRIMARY KEY NOT NULL,
  username TEXT,
  password_enc TEXT,
  api_key_enc TEXT,
  cookies_enc TEXT,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (tracker_slug) REFERENCES trackers (slug) ON DELETE CASCADE ON UPDATE CASCADE
);

INSERT INTO
  credentials_new (
    tracker_slug,
    username,
    password_enc,
    api_key_enc,
    cookies_enc,
    created_at,
    updated_at
  )
SELECT
  t.slug,
  c.username,
  c.password_enc,
  c.api_key_enc,
  c.cookies_enc,
  c.created_at,
  c.updated_at
FROM
  credentials c
  JOIN trackers_old t ON t.id = c.tracker_id;

DROP TABLE credentials;

ALTER TABLE credentials_new
RENAME TO credentials;

CREATE TABLE prowlarr_indexers_new (
  tracker_slug TEXT NOT NULL,
  prowlarr_id INTEGER NOT NULL,
  PRIMARY KEY (tracker_slug, prowlarr_id),
  FOREIGN KEY (tracker_slug) REFERENCES trackers (slug) ON DELETE CASCADE ON UPDATE CASCADE
);

INSERT INTO
  prowlarr_indexers_new (tracker_slug, prowlarr_id)
SELECT
  t.slug,
  p.prowlarr_id
FROM
  prowlarr_indexers p
  JOIN trackers_old t ON t.id = p.tracker_id;

DROP TABLE prowlarr_indexers;

ALTER TABLE prowlarr_indexers_new
RENAME TO prowlarr_indexers;

CREATE TABLE automations_trackers_new (
  tracker_slug TEXT NOT NULL,
  automation_id INTEGER NOT NULL,
  last_triggered DATETIME NOT NULL,
  PRIMARY KEY (tracker_slug, automation_id),
  FOREIGN KEY (tracker_slug) REFERENCES trackers (slug) ON DELETE CASCADE ON UPDATE CASCADE,
  FOREIGN KEY (automation_id) REFERENCES automations (id) ON DELETE CASCADE
);

INSERT INTO
  automations_trackers_new (tracker_slug, automation_id, last_triggered)
SELECT
  t.slug,
  a.automation_id,
  a.last_triggered
FROM
  automations_trackers a
  JOIN trackers_old t ON t.id = a.tracker_id;

DROP TABLE automations_trackers;

ALTER TABLE automations_trackers_new
RENAME TO automations_trackers;

CREATE TABLE qui_trackers_new (
  tracker_slug TEXT NOT NULL,
  tracker_urls TEXT NOT NULL,
  sync_metrics TEXT NOT NULL,
  PRIMARY KEY (tracker_slug),
  FOREIGN KEY (tracker_slug) REFERENCES trackers (slug) ON DELETE CASCADE ON UPDATE CASCADE
);

INSERT INTO
  qui_trackers_new (tracker_slug, tracker_urls, sync_metrics)
SELECT
  t.slug,
  q.tracker_urls,
  q.sync_metrics
FROM
  qui_trackers q
  JOIN trackers_old t ON t.id = q.tracker_id;

DROP TABLE qui_trackers;

ALTER TABLE qui_trackers_new
RENAME TO qui_trackers;

CREATE TABLE user_group_events_new (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  tracker_slug TEXT NOT NULL,
  from_group TEXT,
  to_group TEXT NOT NULL,
  event_type TEXT NOT NULL,
  timestamp DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (tracker_slug) REFERENCES trackers (slug) ON DELETE CASCADE ON UPDATE CASCADE
);

INSERT INTO
  user_group_events_new (
    id,
    tracker_slug,
    from_group,
    to_group,
    event_type,
    timestamp
  )
SELECT
  g.id,
  t.slug,
  g.from_group,
  g.to_group,
  g.event_type,
  g.timestamp
FROM
  user_group_events g
  JOIN trackers_old t ON t.id = g.tracker_id;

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
  name = 'user_group_events_new'
  AND EXISTS (
    SELECT
      1
    FROM
      sqlite_sequence
    WHERE
      name = 'user_group_events'
  );

DROP TABLE user_group_events;

ALTER TABLE user_group_events_new
RENAME TO user_group_events;

CREATE TABLE tracker_custom_metrics_new (
  tracker_slug TEXT NOT NULL,
  metric_key TEXT NOT NULL,
  value TEXT NOT NULL,
  type TEXT NOT NULL,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (tracker_slug, metric_key),
  FOREIGN KEY (tracker_slug) REFERENCES trackers (slug) ON DELETE CASCADE ON UPDATE CASCADE
);

INSERT INTO
  tracker_custom_metrics_new (tracker_slug, metric_key, value, type, updated_at)
SELECT
  t.slug,
  m.metric_key,
  m.value,
  m.type,
  m.updated_at
FROM
  tracker_custom_metrics m
  JOIN trackers_old t ON t.id = m.tracker_id;

DROP TABLE tracker_custom_metrics;

ALTER TABLE tracker_custom_metrics_new
RENAME TO tracker_custom_metrics;

CREATE TABLE targets_new (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  tracker_slug TEXT NOT NULL,
  target_type TEXT NOT NULL,
  target_ref TEXT NOT NULL,
  operator TEXT,
  target_value TEXT,
  is_completed BOOLEAN NOT NULL DEFAULT 0,
  achieved_at DATETIME,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (tracker_slug) REFERENCES trackers (slug) ON DELETE CASCADE ON UPDATE CASCADE
);

INSERT INTO
  targets_new (
    id,
    tracker_slug,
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
  t.slug,
  g.target_type,
  g.target_ref,
  g.operator,
  g.target_value,
  g.is_completed,
  g.achieved_at,
  g.created_at
FROM
  targets g
  JOIN trackers_old t ON t.id = g.tracker_id;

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
  name = 'targets_new'
  AND EXISTS (
    SELECT
      1
    FROM
      sqlite_sequence
    WHERE
      name = 'targets'
  );

DROP TABLE targets;

ALTER TABLE targets_new
RENAME TO targets;

CREATE TABLE notifications_new (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  tracker_slug TEXT,
  type TEXT NOT NULL,
  title TEXT NOT NULL,
  message TEXT NOT NULL,
  actions TEXT NOT NULL DEFAULT '[]',
  is_read BOOLEAN NOT NULL DEFAULT 0,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  duplication_key TEXT,
  FOREIGN KEY (tracker_slug) REFERENCES trackers (slug) ON DELETE CASCADE ON UPDATE CASCADE
);

INSERT INTO
  notifications_new (
    id,
    tracker_slug,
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
  t.slug,
  n.type,
  n.title,
  n.message,
  n.actions,
  n.is_read,
  n.created_at,
  CASE
    WHEN n.duplication_key LIKE 'joindate:%:%'
    AND t.slug IS NOT NULL THEN 'joindate:' || t.slug || substr(
      n.duplication_key,
      10 + instr(substr(n.duplication_key, 10), ':') - 1
    )
    ELSE n.duplication_key
  END
FROM
  notifications n
  LEFT JOIN trackers_old t ON t.id = n.tracker_id
WHERE
  n.tracker_id IS NULL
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
  name = 'notifications_new'
  AND EXISTS (
    SELECT
      1
    FROM
      sqlite_sequence
    WHERE
      name = 'notifications'
  );

DROP TABLE notifications;

ALTER TABLE notifications_new
RENAME TO notifications;

CREATE TABLE tracker_sources_new (
  tracker_slug TEXT NOT NULL,
  source TEXT NOT NULL CHECK (source IN ('api', 'qui', 'userscript')),
  frequency INTEGER NOT NULL DEFAULT 3600,
  PRIMARY KEY (tracker_slug, source),
  FOREIGN KEY (tracker_slug) REFERENCES trackers (slug) ON DELETE CASCADE ON UPDATE CASCADE
);

INSERT INTO
  tracker_sources_new (tracker_slug, source, frequency)
SELECT
  t.slug,
  s.source,
  s.frequency
FROM
  tracker_sources s
  JOIN trackers_old t ON t.id = s.tracker_id;

DROP TABLE tracker_sources;

ALTER TABLE tracker_sources_new
RENAME TO tracker_sources;

CREATE TABLE data_points_new (
  tracker_slug TEXT NOT NULL,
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
  PRIMARY KEY (tracker_slug, timestamp, source),
  FOREIGN KEY (tracker_slug) REFERENCES trackers (slug) ON DELETE CASCADE ON UPDATE CASCADE
);

INSERT INTO
  data_points_new (
    tracker_slug,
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
  t.slug,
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
  JOIN trackers_old t ON t.id = d.tracker_id;

DROP TABLE data_points;

ALTER TABLE data_points_new
RENAME TO data_points;

CREATE TABLE api_keys_new (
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
  FOREIGN KEY (tracker_slug) REFERENCES trackers (slug) ON DELETE CASCADE ON UPDATE CASCADE
);

INSERT INTO
  api_keys_new (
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
  name = 'api_keys_new'
  AND EXISTS (
    SELECT
      1
    FROM
      sqlite_sequence
    WHERE
      name = 'api_keys'
  );

DROP TABLE api_keys;

ALTER TABLE api_keys_new
RENAME TO api_keys;

DELETE FROM scheduled_jobs
WHERE
  json_extract(payload, '$.tracker_id') IS NOT NULL
  AND CAST(json_extract(payload, '$.tracker_id') AS INTEGER) NOT IN (
    SELECT
      id
    FROM
      trackers_old
  );

UPDATE scheduled_jobs
SET
  payload = json_set(
    json_remove(payload, '$.tracker_id'),
    '$.tracker_slug',
    t.slug
  )
FROM
  trackers_old t
WHERE
  t.id = CAST(
    json_extract(scheduled_jobs.payload, '$.tracker_id') AS INTEGER
  );

UPDATE automations
SET
  actions = (
    SELECT
      json_group_array(
        json(
          CASE
            WHEN t.slug IS NOT NULL THEN json_set(
              json_remove(a.value, '$.action_payload.tracker_id'),
              '$.action_payload.tracker_slug',
              t.slug
            )
            ELSE a.value
          END
        )
      )
    FROM
      json_each(automations.actions) a
      LEFT JOIN trackers_old t ON t.id = CAST(
        json_extract(a.value, '$.action_payload.tracker_id') AS INTEGER
      )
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
            WHEN t.slug IS NOT NULL THEN json_set(
              json_remove(a.value, '$.action.action_payload.tracker_id'),
              '$.action.action_payload.tracker_slug',
              t.slug
            )
            ELSE a.value
          END
        )
      )
    FROM
      json_each(notifications.actions) a
      LEFT JOIN trackers_old t ON t.id = CAST(
        json_extract(a.value, '$.action.action_payload.tracker_id') AS INTEGER
      )
  )
WHERE
  json_type(actions) = 'array';

DROP TABLE trackers_old;

CREATE INDEX idx_data_points_tracker_source_timestamp ON data_points (tracker_slug, source, timestamp);

CREATE INDEX idx_data_points_timestamp ON data_points (timestamp);

CREATE INDEX idx_user_group_events_tracker_timestamp ON user_group_events (tracker_slug, timestamp);

CREATE INDEX idx_notifications_is_read_created_at ON notifications (is_read, created_at);

CREATE INDEX idx_notifications_tracker_slug ON notifications (tracker_slug);

CREATE UNIQUE INDEX idx_notifications_duplication_key ON notifications (duplication_key);

CREATE INDEX idx_targets_tracker_slug ON targets (tracker_slug);

CREATE INDEX idx_automations_trackers_automation_id ON automations_trackers (automation_id);
