package database

import (
	"slices"
	"testing"
)

const quiGroupMigration = 22

// Old URL links can't be turned into group names, so migration 22 drops them and leaves
// qui_trackers keyed by tracker with a group_name in place of tracker_urls.
func TestQuiGroupMigrationUp(t *testing.T) {
	db, migrate := slugPKMigratorAt(t, quiGroupMigration-1)
	mustExec(t, db, `INSERT INTO trackers (name, url, slug) VALUES ('Alpha', 'https://alpha.example', 'alpha'), ('Beta', 'https://beta.example', 'beta')`)
	mustExec(t, db, `INSERT INTO qui_trackers (tracker_slug, tracker_urls, sync_metrics) VALUES ('alpha', '["alpha.example"]', '["upload","seedsize"]')`)

	if err := migrate(quiGroupMigration); err != nil {
		t.Fatalf("migration %d up: %v", quiGroupMigration, err)
	}

	if n := one(t, db, `SELECT COUNT(*) FROM qui_trackers`); n != "0" {
		t.Errorf("qui_trackers rows after migration = %s, want 0 (links must be set up again)", n)
	}
	cols := columns(t, db, "qui_trackers")
	if slices.Contains(cols, "tracker_urls") {
		t.Errorf("qui_trackers still has tracker_urls: %v", cols)
	}
	for _, c := range []string{"tracker_slug", "group_name", "sync_metrics"} {
		if !slices.Contains(cols, c) {
			t.Errorf("qui_trackers is missing %s: %v", c, cols)
		}
	}
	if n := one(t, db, `SELECT COUNT(*) FROM trackers`); n != "2" {
		t.Errorf("trackers after migration = %s, want 2 (only links are dropped)", n)
	}

	// the new shape works: a group is required, one link per tracker, and links follow
	// their tracker
	mustExec(t, db, `INSERT INTO qui_trackers (tracker_slug, group_name, sync_metrics) VALUES ('alpha', 'Alpha', '["seedsize"]')`)
	if _, err := db.Exec(`INSERT INTO qui_trackers (tracker_slug, sync_metrics) VALUES ('beta', '["seedsize"]')`); err == nil {
		t.Errorf("insert without group_name succeeded, want NOT NULL to reject it")
	}
	if _, err := db.Exec(`INSERT INTO qui_trackers (tracker_slug, group_name, sync_metrics) VALUES ('alpha', 'Other', '[]')`); err == nil {
		t.Errorf("second link for alpha succeeded, want the primary key to reject it")
	}
	if _, err := db.Exec(`INSERT INTO qui_trackers (tracker_slug, group_name, sync_metrics) VALUES ('missing', 'X', '[]')`); err == nil {
		t.Errorf("link to an unknown tracker succeeded, want the foreign key to reject it")
	}
	mustExec(t, db, `UPDATE trackers SET slug = 'alpha2' WHERE slug = 'alpha'`)
	if got := one(t, db, `SELECT tracker_slug || '|' || group_name FROM qui_trackers`); got != "alpha2|Alpha" {
		t.Errorf("after renaming the tracker = %s, want alpha2|Alpha", got)
	}
	mustExec(t, db, `DELETE FROM trackers WHERE slug = 'alpha2'`)
	if n := one(t, db, `SELECT COUNT(*) FROM qui_trackers`); n != "0" {
		t.Errorf("links after deleting the tracker = %s, want 0", n)
	}
}

// Going back down restores tracker_urls (empty, since group names can't become URLs).
func TestQuiGroupMigrationDown(t *testing.T) {
	db, migrate := slugPKMigratorAt(t, quiGroupMigration)
	mustExec(t, db, `INSERT INTO trackers (name, url, slug) VALUES ('Alpha', 'https://alpha.example', 'alpha')`)
	mustExec(t, db, `INSERT INTO qui_trackers (tracker_slug, group_name, sync_metrics) VALUES ('alpha', 'Alpha', '["seedsize"]')`)

	if err := migrate(quiGroupMigration - 1); err != nil {
		t.Fatalf("migration %d down: %v", quiGroupMigration, err)
	}
	cols := columns(t, db, "qui_trackers")
	if slices.Contains(cols, "group_name") || !slices.Contains(cols, "tracker_urls") {
		t.Errorf("qui_trackers columns after down = %v, want tracker_urls and no group_name", cols)
	}
	if n := one(t, db, `SELECT COUNT(*) FROM qui_trackers`); n != "0" {
		t.Errorf("rows after down = %s, want 0", n)
	}
	mustExec(t, db, `INSERT INTO qui_trackers (tracker_slug, tracker_urls, sync_metrics) VALUES ('alpha', '["alpha.example"]', '[]')`)
}
