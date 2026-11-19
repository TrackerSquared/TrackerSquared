package database

import (
	"database/sql"
	"slices"
	"strings"
	"testing"
)

const slugPKMigration = 21

// Every table that belongs to a tracker. After migration 21 each one should
// reference trackers(slug) through a tracker_slug column.
var trackerChildTables = []string{
	"api_keys",
	"automations_trackers",
	"credentials",
	"data_points",
	"notifications",
	"prowlarr_indexers",
	"qui_trackers",
	"targets",
	"tracker_custom_metrics",
	"tracker_sources",
	"user_group_events",
}

// rowsOf runs query and returns each row with its columns joined by "|".
// NULL is rendered as "NULL" so it can be told apart from an empty string.
func rowsOf(t *testing.T, db *sql.DB, query string, args ...any) []string {
	t.Helper()
	rows, err := db.Query(query, args...)
	if err != nil {
		t.Fatalf("query %q: %v", query, err)
	}
	defer rows.Close()
	cols, err := rows.Columns()
	if err != nil {
		t.Fatalf("columns: %v", err)
	}
	var out []string
	for rows.Next() {
		vals := make([]sql.NullString, len(cols))
		ptrs := make([]any, len(cols))
		for i := range vals {
			ptrs[i] = &vals[i]
		}
		if err := rows.Scan(ptrs...); err != nil {
			t.Fatalf("scan: %v", err)
		}
		parts := make([]string, len(vals))
		for i, v := range vals {
			if v.Valid {
				parts[i] = v.String
			} else {
				parts[i] = "NULL"
			}
		}
		out = append(out, strings.Join(parts, "|"))
	}
	if err := rows.Err(); err != nil {
		t.Fatalf("rows: %v", err)
	}
	return out
}

func one(t *testing.T, db *sql.DB, query string, args ...any) string {
	t.Helper()
	got := rowsOf(t, db, query, args...)
	if len(got) != 1 {
		t.Fatalf("query %q returned %d rows, want 1: %v", query, len(got), got)
	}
	return got[0]
}

func mustExec(t *testing.T, db *sql.DB, query string, args ...any) {
	t.Helper()
	if _, err := db.Exec(query, args...); err != nil {
		t.Fatalf("exec %q: %v", query, err)
	}
}

// slugPKMigratorAt is migratorAt pinned to a single connection, so a
// per-connection PRAGMA (see withoutForeignKeys) applies to everything that
// follows, including the migration itself.
func slugPKMigratorAt(t *testing.T, version uint) (*sql.DB, func(uint) error) {
	t.Helper()
	db, m := migratorAt(t, version)
	db.SetMaxOpenConns(1)
	if got := one(t, db, `PRAGMA foreign_keys`); got != "1" {
		t.Fatalf("foreign_keys = %s, want 1; cascade tests would be meaningless", got)
	}
	return db, m.Migrate
}

// withoutForeignKeys runs fn with enforcement off, to plant rows that a database
// created before foreign keys were enforced could contain.
func withoutForeignKeys(t *testing.T, db *sql.DB, fn func()) {
	t.Helper()
	mustExec(t, db, `PRAGMA foreign_keys = OFF`)
	defer mustExec(t, db, `PRAGMA foreign_keys = ON`)
	fn()
}

// seedV20 fills a version 20 database with one row per tracker-owned table.
// Tracker ids are deliberately not 1 and 2, so a mapping that confuses ids
// with row positions shows up.
func seedV20(t *testing.T, db *sql.DB) {
	t.Helper()
	for _, q := range []string{
		`INSERT INTO trackers (id, name, url, slug) VALUES
			(3, 'Alpha', 'https://alpha.example', 'alpha'),
			(7, 'Beta', 'https://beta.example', 'beta')`,
		`INSERT INTO credentials (tracker_id, username) VALUES (3, 'u-alpha'), (7, 'u-beta')`,
		`INSERT INTO prowlarr_indexers (tracker_id, prowlarr_id) VALUES (3, 101), (7, 102)`,
		`INSERT INTO automations (id, name, triggers, actions) VALUES
			(1, 'auto', '[]', '[{"action_type":"tracker","action_target":"buy","action_payload":{"tracker_id":"7","action_name":"Buy"}},{"action_type":"notification","action_target":"send","action_payload":{"message":"hi"}}]')`,
		`INSERT INTO automations_trackers (tracker_id, automation_id, last_triggered) VALUES (7, 1, '2024-01-01 00:00:00')`,
		`INSERT INTO qui_trackers (tracker_id, tracker_urls, sync_metrics) VALUES (3, '["https://alpha.example"]', '["upload"]')`,
		`INSERT INTO user_group_events (id, tracker_id, from_group, to_group, event_type) VALUES (10, 7, 'User', 'Power User', 'promotion')`,
		`INSERT INTO tracker_custom_metrics (tracker_id, metric_key, value, type) VALUES (3, 'monthlyUploads', '4', 'int')`,
		`INSERT INTO targets (id, tracker_id, target_type, target_ref) VALUES (20, 3, 'metric', 'upload')`,
		`INSERT INTO notifications (id, tracker_id, type, title, message, actions, duplication_key) VALUES
			(30, 3, 'info', 'join', 'm', '[{"label":"Set","style":"primary","action":{"action_type":"tracker","action_target":"set_join_date","action_payload":{"tracker_id":"3","join_date":"2024-01-01T00:00:00Z"}}}]', 'joindate:3:2024-01-01 00:00:00'),
			(31, NULL, 'info', 'global', 'm', '[]', NULL),
			(32, 7, 'info', 'null actions', 'm', 'null', NULL)`,
		`INSERT INTO tracker_sources (tracker_id, source, frequency) VALUES (3, 'api', 60), (7, 'qui', 120)`,
		`INSERT INTO data_points (tracker_id, timestamp, source, upload) VALUES
			(3, '2024-01-01 00:00:00', 'api', 100),
			(7, '2024-01-02 00:00:00', 'api', 200)`,
		`INSERT INTO api_keys (id, name, key_hash, prefix, scope, tracker_slug) VALUES (1, 'key', 'hash', 'pfx', 'ingest', 'beta')`,
		`INSERT INTO scheduled_jobs (id, category, payload, last_run, next_run) VALUES
			(1, 'tracker_sync', '{"source":"api","tracker_id":"7"}', '2024-01-01', '2024-01-01'),
			(2, 'automation', '{"automation_id":"1"}', '2024-01-01', '2024-01-01')`,
	} {
		mustExec(t, db, q)
	}
}

func migratedV21(t *testing.T) *sql.DB {
	t.Helper()
	db, migrate := slugPKMigratorAt(t, slugPKMigration-1)
	seedV20(t, db)
	if err := migrate(slugPKMigration); err != nil {
		t.Fatalf("migration %d up: %v", slugPKMigration, err)
	}
	return db
}

func columns(t *testing.T, db *sql.DB, table string) []string {
	t.Helper()
	return rowsOf(t, db, `SELECT name FROM pragma_table_info(?) ORDER BY cid`, table)
}

// The slug is the trackers primary key, and the integer id is gone.
func TestSlugPKMigrationTrackersKeyedBySlug(t *testing.T) {
	db := migratedV21(t)

	if cols := columns(t, db, "trackers"); slices.Contains(cols, "id") {
		t.Errorf("trackers still has an id column: %v", cols)
	}
	if got := one(t, db, `SELECT pk, "notnull" FROM pragma_table_info('trackers') WHERE name = 'slug'`); got != "1|1" {
		t.Errorf("trackers.slug pk|notnull = %s, want 1|1", got)
	}
	got := rowsOf(t, db, `SELECT slug, name, url FROM trackers ORDER BY slug`)
	want := []string{"alpha|Alpha|https://alpha.example", "beta|Beta|https://beta.example"}
	if !slices.Equal(got, want) {
		t.Errorf("trackers = %v, want %v", got, want)
	}
}

// No table keeps a tracker_id column, and every tracker-owned table points at
// trackers(slug), cascading both deletes and renames.
func TestSlugPKMigrationForeignKeys(t *testing.T) {
	db := migratedV21(t)

	if got := rowsOf(t, db, `
		SELECT m.name FROM sqlite_master m, pragma_table_info(m.name) p
		WHERE m.type = 'table' AND p.name = 'tracker_id'`); len(got) != 0 {
		t.Errorf("tables still have tracker_id: %v", got)
	}

	got := rowsOf(t, db, `
		SELECT m.name, f."from", f."to", f.on_update, f.on_delete
		FROM sqlite_master m, pragma_foreign_key_list(m.name) f
		WHERE m.type = 'table' AND f."table" = 'trackers'
		ORDER BY m.name`)
	var want []string
	for _, table := range trackerChildTables {
		want = append(want, table+"|tracker_slug|slug|CASCADE|CASCADE")
	}
	if !slices.Equal(got, want) {
		t.Errorf("foreign keys to trackers:\n got %v\nwant %v", got, want)
	}

	if got := rowsOf(t, db, `PRAGMA foreign_key_check`); len(got) != 0 {
		t.Errorf("foreign_key_check: %v", got)
	}
	if got := rowsOf(t, db, `SELECT name FROM sqlite_master WHERE sql LIKE '%trackers_old%'`); len(got) != 0 {
		t.Errorf("schema still references trackers_old: %v", got)
	}
}

// Each child row ends up attached to the same tracker it belonged to before.
func TestSlugPKMigrationChildRowsKeepTheirTracker(t *testing.T) {
	db := migratedV21(t)

	for _, tc := range []struct {
		query string
		want  []string
	}{
		{`SELECT tracker_slug, username FROM credentials ORDER BY 1`, []string{"alpha|u-alpha", "beta|u-beta"}},
		{`SELECT tracker_slug, prowlarr_id FROM prowlarr_indexers ORDER BY 1`, []string{"alpha|101", "beta|102"}},
		{`SELECT tracker_slug, automation_id FROM automations_trackers`, []string{"beta|1"}},
		{`SELECT tracker_slug, sync_metrics FROM qui_trackers`, []string{`alpha|["upload"]`}},
		{`SELECT id, tracker_slug, to_group FROM user_group_events`, []string{"10|beta|Power User"}},
		{`SELECT tracker_slug, metric_key, value FROM tracker_custom_metrics`, []string{"alpha|monthlyUploads|4"}},
		{`SELECT id, tracker_slug, target_ref FROM targets`, []string{"20|alpha|upload"}},
		{`SELECT id, tracker_slug FROM notifications ORDER BY id`, []string{"30|alpha", "31|NULL", "32|beta"}},
		{`SELECT tracker_slug, source, frequency FROM tracker_sources ORDER BY 1`, []string{"alpha|api|60", "beta|qui|120"}},
		{`SELECT tracker_slug, upload FROM data_points ORDER BY 1`, []string{"alpha|100", "beta|200"}},
		{`SELECT id, tracker_slug FROM api_keys`, []string{"1|beta"}},
	} {
		if got := rowsOf(t, db, tc.query); !slices.Equal(got, tc.want) {
			t.Errorf("%s\n got %v\nwant %v", tc.query, got, tc.want)
		}
	}
}

// Tracker ids stored inside JSON become tracker_slug. Everything else in the
// payload stays as it was.
func TestSlugPKMigrationRewritesStoredPayloads(t *testing.T) {
	db := migratedV21(t)

	t.Run("scheduled jobs", func(t *testing.T) {
		got := rowsOf(t, db, `
			SELECT id, json_extract(payload, '$.tracker_slug'), json_type(payload, '$.tracker_id'), json_extract(payload, '$.source')
			FROM scheduled_jobs ORDER BY id`)
		want := []string{"1|beta|NULL|api", "2|NULL|NULL|NULL"}
		if !slices.Equal(got, want) {
			t.Errorf("jobs = %v, want %v", got, want)
		}
		if got := one(t, db, `SELECT json_extract(payload, '$.automation_id') FROM scheduled_jobs WHERE id = 2`); got != "1" {
			t.Errorf("job without a tracker changed: automation_id = %s", got)
		}
	})

	t.Run("automation actions", func(t *testing.T) {
		got := one(t, db, `
			SELECT json_array_length(actions),
				json_extract(actions, '$[0].action_payload.tracker_slug'),
				json_type(actions, '$[0].action_payload.tracker_id'),
				json_extract(actions, '$[0].action_payload.action_name'),
				json_extract(actions, '$[0].action_target'),
				json_extract(actions, '$[1].action_payload.message')
			FROM automations WHERE id = 1`)
		if want := "2|beta|NULL|Buy|buy|hi"; got != want {
			t.Errorf("automation actions = %s, want %s", got, want)
		}
	})

	t.Run("notification actions", func(t *testing.T) {
		got := one(t, db, `
			SELECT json_extract(actions, '$[0].action.action_payload.tracker_slug'),
				json_type(actions, '$[0].action.action_payload.tracker_id'),
				json_extract(actions, '$[0].action.action_payload.join_date'),
				json_extract(actions, '$[0].label')
			FROM notifications WHERE id = 30`)
		if want := "alpha|NULL|2024-01-01T00:00:00Z|Set"; got != want {
			t.Errorf("notification actions = %s, want %s", got, want)
		}
	})

	t.Run("notification actions without a tracker are untouched", func(t *testing.T) {
		got := rowsOf(t, db, `SELECT id, actions FROM notifications WHERE id IN (31, 32) ORDER BY id`)
		want := []string{"31|[]", "32|null"}
		if !slices.Equal(got, want) {
			t.Errorf("notifications = %v, want %v", got, want)
		}
	})

	t.Run("duplication key", func(t *testing.T) {
		if got := one(t, db, `SELECT duplication_key FROM notifications WHERE id = 30`); got != "joindate:alpha:2024-01-01 00:00:00" {
			t.Errorf("duplication_key = %q, want joindate:alpha:2024-01-01 00:00:00", got)
		}
	})
}

// Rows for a tracker that no longer exists (possible from before foreign keys
// were enforced) are dropped, as ON DELETE CASCADE would have done. Sync jobs
// for such a tracker are deleted. Automation actions that name one are left
// alone rather than silently rewritten.
func TestSlugPKMigrationDanglingReferences(t *testing.T) {
	db, migrate := slugPKMigratorAt(t, slugPKMigration-1)
	seedV20(t, db)
	withoutForeignKeys(t, db, func() {
		mustExec(t, db, `INSERT INTO data_points (tracker_id, timestamp, source, upload) VALUES (99, '2024-01-03 00:00:00', 'api', 999)`)
		mustExec(t, db, `INSERT INTO notifications (id, tracker_id, type, title, message) VALUES (40, 99, 'info', 'orphan', 'm')`)
		mustExec(t, db, `INSERT INTO targets (id, tracker_id, target_type, target_ref) VALUES (41, 99, 'metric', 'upload')`)
	})
	mustExec(t, db, `INSERT INTO scheduled_jobs (id, category, payload, last_run, next_run) VALUES
		(3, 'tracker_sync', '{"source":"api","tracker_id":"99"}', '2024-01-01', '2024-01-01')`)
	mustExec(t, db, `INSERT INTO automations (id, name, triggers, actions) VALUES
		(2, 'dangling', '[]', '[{"action_type":"prowlarr","action_payload":{"tracker_id":"99"}}]')`)

	if err := migrate(slugPKMigration); err != nil {
		t.Fatalf("migration %d up: %v", slugPKMigration, err)
	}

	if got := one(t, db, `SELECT count(*) FROM data_points WHERE upload = 999`); got != "0" {
		t.Errorf("orphan data point kept")
	}
	if got := one(t, db, `SELECT count(*) FROM notifications WHERE id = 40`); got != "0" {
		t.Errorf("orphan notification kept")
	}
	if got := one(t, db, `SELECT count(*) FROM targets WHERE id = 41`); got != "0" {
		t.Errorf("orphan target kept")
	}
	if got := one(t, db, `SELECT count(*) FROM notifications WHERE id = 31`); got != "1" {
		t.Errorf("notification with no tracker was dropped")
	}
	if got := one(t, db, `SELECT count(*) FROM scheduled_jobs WHERE id = 3`); got != "0" {
		t.Errorf("sync job for a missing tracker kept")
	}
	if got := one(t, db, `SELECT actions FROM automations WHERE id = 2`); got != `[{"action_type":"prowlarr","action_payload":{"tracker_id":"99"}}]` {
		t.Errorf("dangling automation action changed: %s", got)
	}
}

// AUTOINCREMENT ids are never reused, even after the tables are rebuilt.
func TestSlugPKMigrationKeepsAutoincrementSequences(t *testing.T) {
	db, migrate := slugPKMigratorAt(t, slugPKMigration-1)
	seedV20(t, db)
	mustExec(t, db, `INSERT INTO targets (id, tracker_id, target_type, target_ref) VALUES (50, 3, 'metric', 'download')`)
	mustExec(t, db, `DELETE FROM targets WHERE id = 50`)
	mustExec(t, db, `INSERT INTO notifications (id, type, title, message) VALUES (60, 'info', 't', 'm')`)
	mustExec(t, db, `DELETE FROM notifications WHERE id = 60`)

	if err := migrate(slugPKMigration); err != nil {
		t.Fatalf("migration %d up: %v", slugPKMigration, err)
	}

	mustExec(t, db, `INSERT INTO targets (tracker_slug, target_type, target_ref) VALUES ('alpha', 'metric', 'ratio')`)
	if got := one(t, db, `SELECT max(id) FROM targets`); got != "51" {
		t.Errorf("next target id = %s, want 51", got)
	}
	mustExec(t, db, `INSERT INTO notifications (type, title, message) VALUES ('info', 't', 'm')`)
	if got := one(t, db, `SELECT max(id) FROM notifications`); got != "61" {
		t.Errorf("next notification id = %s, want 61", got)
	}
}

// After the migration the new keys behave as intended: renames and deletes
// cascade, slugs are required, and comparisons are case-sensitive.
func TestSlugPKMigrationConstraints(t *testing.T) {
	t.Run("rename cascades to every child", func(t *testing.T) {
		db := migratedV21(t)
		mustExec(t, db, `UPDATE trackers SET slug = 'beta-renamed' WHERE slug = 'beta'`)
		for _, table := range trackerChildTables {
			if got := one(t, db, `SELECT count(*) FROM `+table+` WHERE tracker_slug = 'beta'`); got != "0" {
				t.Errorf("%s still has %s rows for the old slug", table, got)
			}
		}
		if got := one(t, db, `SELECT count(*) FROM data_points WHERE tracker_slug = 'beta-renamed'`); got != "1" {
			t.Errorf("data_points for renamed tracker = %s, want 1", got)
		}
		if got := one(t, db, `SELECT count(*) FROM api_keys WHERE tracker_slug = 'beta-renamed'`); got != "1" {
			t.Errorf("api_keys for renamed tracker = %s, want 1", got)
		}
	})

	t.Run("delete cascades to every child", func(t *testing.T) {
		db := migratedV21(t)
		mustExec(t, db, `DELETE FROM trackers WHERE slug = 'alpha'`)
		for _, table := range trackerChildTables {
			if got := one(t, db, `SELECT count(*) FROM `+table+` WHERE tracker_slug = 'alpha'`); got != "0" {
				t.Errorf("%s kept %s rows for a deleted tracker", table, got)
			}
		}
		if got := one(t, db, `SELECT count(*) FROM notifications WHERE id = 31`); got != "1" {
			t.Errorf("deleting a tracker removed a notification that had no tracker")
		}
	})

	t.Run("slug is required", func(t *testing.T) {
		db := migratedV21(t)
		if _, err := db.Exec(`INSERT INTO trackers (slug, name, url) VALUES (NULL, 'n', 'https://n.example')`); err == nil {
			t.Errorf("inserted a tracker with a NULL slug")
		}
	})

	t.Run("child must name an existing tracker", func(t *testing.T) {
		db := migratedV21(t)
		if _, err := db.Exec(`INSERT INTO tracker_sources (tracker_slug, source, frequency) VALUES ('missing', 'api', 60)`); err == nil {
			t.Errorf("inserted a source for a tracker that does not exist")
		}
	})

	t.Run("slug comparison is case-sensitive", func(t *testing.T) {
		db := migratedV21(t)
		if got := one(t, db, `SELECT count(*) FROM trackers WHERE slug = 'ALPHA'`); got != "0" {
			t.Errorf("slug = 'ALPHA' matched %s trackers; NOCASE should be gone", got)
		}
	})

	t.Run("indexes are recreated", func(t *testing.T) {
		db := migratedV21(t)
		got := rowsOf(t, db, `SELECT name || ':' || tbl_name FROM sqlite_master WHERE type = 'index' AND name LIKE 'idx_%' ORDER BY name`)
		want := []string{
			"idx_automations_trackers_automation_id:automations_trackers",
			"idx_data_points_timestamp:data_points",
			"idx_data_points_tracker_source_timestamp:data_points",
			"idx_notifications_duplication_key:notifications",
			"idx_notifications_is_read_created_at:notifications",
			"idx_notifications_tracker_slug:notifications",
			"idx_targets_tracker_slug:targets",
			"idx_user_group_events_tracker_timestamp:user_group_events",
		}
		if !slices.Equal(got, want) {
			t.Errorf("indexes:\n got %v\nwant %v", got, want)
		}
	})
}

// A tracker without a slug cannot be keyed, so the migration fails and leaves
// the database as it was instead of inventing one.
func TestSlugPKMigrationFailsOnMissingSlug(t *testing.T) {
	db, migrate := slugPKMigratorAt(t, slugPKMigration-1)
	seedV20(t, db)
	mustExec(t, db, `INSERT INTO trackers (id, name, url, slug) VALUES (9, 'NoSlug', 'https://noslug.example', NULL)`)

	if err := migrate(slugPKMigration); err == nil {
		t.Fatalf("migration %d succeeded with a NULL slug", slugPKMigration)
	}
	if cols := columns(t, db, "trackers"); !slices.Contains(cols, "id") {
		t.Errorf("failed migration was not rolled back; trackers columns = %v", cols)
	}
	if got := one(t, db, `SELECT count(*) FROM data_points WHERE tracker_id IN (3, 7)`); got != "2" {
		t.Errorf("failed migration lost data points: %s left", got)
	}
}

// schemaFingerprint describes columns, foreign keys and indexes, so two
// databases can be compared without caring about whitespace in CREATE TABLE.
func schemaFingerprint(t *testing.T, db *sql.DB) []string {
	t.Helper()
	cols := rowsOf(t, db, `
		SELECT m.name, p.name, p.type, p."notnull", p.pk, ifnull(p.dflt_value, '')
		FROM sqlite_master m, pragma_table_info(m.name) p
		WHERE m.type = 'table' AND m.name NOT IN ('schema_migrations', 'sqlite_sequence')
		ORDER BY m.name, p.cid`)
	fks := rowsOf(t, db, `
		SELECT m.name, f."table", f."from", f."to", f.on_update, f.on_delete
		FROM sqlite_master m, pragma_foreign_key_list(m.name) f
		WHERE m.type = 'table'
		ORDER BY m.name, f.id`)
	idx := rowsOf(t, db, `
		SELECT name, tbl_name FROM sqlite_master
		WHERE type = 'index' AND name NOT LIKE 'sqlite_autoindex_%' AND name != 'version_unique'
		ORDER BY name`)
	return slices.Concat(cols, fks, idx)
}

// Migrating down gives back the version 20 schema, with integer ids that link
// each child row to the same tracker it belonged to, and payloads that use
// tracker_id again.
func TestSlugPKMigrationDown(t *testing.T) {
	db, migrate := slugPKMigratorAt(t, slugPKMigration-1)
	seedV20(t, db)
	if err := migrate(slugPKMigration); err != nil {
		t.Fatalf("migration %d up: %v", slugPKMigration, err)
	}
	if err := migrate(slugPKMigration - 1); err != nil {
		t.Fatalf("migration %d down: %v", slugPKMigration, err)
	}

	t.Run("schema matches version 20", func(t *testing.T) {
		fresh, _ := migratorAt(t, slugPKMigration-1)
		got, want := schemaFingerprint(t, db), schemaFingerprint(t, fresh)
		if !slices.Equal(got, want) {
			t.Errorf("schema after down differs from version 20:\n got %v\nwant %v", got, want)
		}
	})

	t.Run("children link to the same tracker", func(t *testing.T) {
		for _, tc := range []struct {
			query string
			want  []string
		}{
			{`SELECT t.slug, c.username FROM credentials c JOIN trackers t ON t.id = c.tracker_id ORDER BY 1`, []string{"alpha|u-alpha", "beta|u-beta"}},
			{`SELECT t.slug, d.upload FROM data_points d JOIN trackers t ON t.id = d.tracker_id ORDER BY 1`, []string{"alpha|100", "beta|200"}},
			{`SELECT t.slug, a.automation_id FROM automations_trackers a JOIN trackers t ON t.id = a.tracker_id`, []string{"beta|1"}},
			{`SELECT g.id, t.slug FROM targets g JOIN trackers t ON t.id = g.tracker_id`, []string{"20|alpha"}},
			{`SELECT n.id, ifnull(t.slug, 'NULL') FROM notifications n LEFT JOIN trackers t ON t.id = n.tracker_id ORDER BY n.id`, []string{"30|alpha", "31|NULL", "32|beta"}},
			{`SELECT tracker_slug FROM api_keys`, []string{"beta"}},
		} {
			if got := rowsOf(t, db, tc.query); !slices.Equal(got, tc.want) {
				t.Errorf("%s\n got %v\nwant %v", tc.query, got, tc.want)
			}
		}
	})

	t.Run("payloads use tracker_id as a string", func(t *testing.T) {
		betaID := one(t, db, `SELECT id FROM trackers WHERE slug = 'beta'`)
		alphaID := one(t, db, `SELECT id FROM trackers WHERE slug = 'alpha'`)

		if got := one(t, db, `SELECT json_extract(payload, '$.tracker_id'), json_type(payload, '$.tracker_id'), json_type(payload, '$.tracker_slug') FROM scheduled_jobs WHERE id = 1`); got != betaID+"|text|NULL" {
			t.Errorf("job payload = %s, want %s|text|NULL", got, betaID)
		}
		if got := one(t, db, `SELECT json_extract(actions, '$[0].action_payload.tracker_id'), json_type(actions, '$[0].action_payload.tracker_slug') FROM automations WHERE id = 1`); got != betaID+"|NULL" {
			t.Errorf("automation payload = %s, want %s|NULL", got, betaID)
		}
		if got := one(t, db, `SELECT json_extract(actions, '$[0].action.action_payload.tracker_id') FROM notifications WHERE id = 30`); got != alphaID {
			t.Errorf("notification payload tracker_id = %s, want %s", got, alphaID)
		}
		if got := one(t, db, `SELECT duplication_key FROM notifications WHERE id = 30`); got != "joindate:"+alphaID+":2024-01-01 00:00:00" {
			t.Errorf("duplication_key = %q", got)
		}
	})

	t.Run("foreign keys hold", func(t *testing.T) {
		if got := rowsOf(t, db, `PRAGMA foreign_key_check`); len(got) != 0 {
			t.Errorf("foreign_key_check: %v", got)
		}
	})
}

// Up, down, up again leaves the same data as a single up.
func TestSlugPKMigrationRoundTrip(t *testing.T) {
	once := migratedV21(t)

	db, migrate := slugPKMigratorAt(t, slugPKMigration-1)
	seedV20(t, db)
	for _, v := range []uint{slugPKMigration, slugPKMigration - 1, slugPKMigration} {
		if err := migrate(v); err != nil {
			t.Fatalf("migrate to %d: %v", v, err)
		}
	}

	for _, q := range []string{
		// created_at defaults to the insert time, which differs between the
		// two databases, so it is left out.
		`SELECT slug, name, url, join_date, is_active, last_sync FROM trackers ORDER BY slug`,
		`SELECT * FROM data_points ORDER BY tracker_slug, timestamp`,
		`SELECT id, tracker_slug, type, title, message, actions, is_read, duplication_key FROM notifications ORDER BY id`,
		`SELECT * FROM scheduled_jobs ORDER BY id`,
		`SELECT * FROM automations ORDER BY id`,
		`SELECT id, name, tracker_slug, scope FROM api_keys ORDER BY id`,
		`SELECT tracker_slug, username FROM credentials ORDER BY tracker_slug`,
	} {
		if got, want := rowsOf(t, db, q), rowsOf(t, once, q); !slices.Equal(got, want) {
			t.Errorf("%s\n round trip %v\n       once %v", q, got, want)
		}
	}
}
