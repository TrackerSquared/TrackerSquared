package database

import (
	"slices"
	"testing"
)

const trackerJoinMigration = 25

// Existing trackers come out of migration 25 with an unknown join, and the method is limited to
// the known values.
func TestTrackerJoinMigrationUp(t *testing.T) {
	db, migrate := slugPKMigratorAt(t, trackerJoinMigration-1)
	mustExec(t, db, `INSERT INTO trackers (name, url, slug) VALUES ('Alpha', 'https://alpha.example', 'alpha'), ('Beta', 'https://beta.example', 'beta')`)

	if err := migrate(trackerJoinMigration); err != nil {
		t.Fatalf("migration %d up: %v", trackerJoinMigration, err)
	}

	cols := columns(t, db, "trackers")
	for _, c := range []string{"join_method", "joined_from", "join_note"} {
		if !slices.Contains(cols, c) {
			t.Errorf("trackers is missing %s: %v", c, cols)
		}
	}
	if n := one(t, db, `SELECT COUNT(*) FROM trackers WHERE join_method IS NULL AND joined_from IS NULL AND join_note IS NULL`); n != "2" {
		t.Errorf("trackers with an unknown join = %s, want 2", n)
	}

	for _, m := range []string{"invite", "recruitment", "interview", "open_signup", "other"} {
		mustExec(t, db, `UPDATE trackers SET join_method = ? WHERE slug = 'alpha'`, m)
	}
	if _, err := db.Exec(`UPDATE trackers SET join_method = 'seedbox' WHERE slug = 'alpha'`); err == nil {
		t.Errorf("unknown join_method accepted, want the CHECK constraint to reject it")
	}
	mustExec(t, db, `UPDATE trackers SET join_method = 'invite', joined_from = 'not-a-tracker' WHERE slug = 'beta'`)
	mustExec(t, db, `DELETE FROM trackers WHERE slug = 'alpha'`)
	mustExec(t, db, `UPDATE trackers SET joined_from = 'alpha' WHERE slug = 'beta'`)
}

// Going back down drops the join columns and keeps the trackers.
func TestTrackerJoinMigrationDown(t *testing.T) {
	db, migrate := slugPKMigratorAt(t, trackerJoinMigration)
	mustExec(t, db, `INSERT INTO trackers (name, url, slug, join_method, joined_from, join_note) VALUES ('Alpha', 'https://alpha.example', 'alpha', 'invite', 'red', 'note')`)

	if err := migrate(trackerJoinMigration - 1); err != nil {
		t.Fatalf("migration %d down: %v", trackerJoinMigration, err)
	}

	cols := columns(t, db, "trackers")
	for _, c := range []string{"join_method", "joined_from", "join_note"} {
		if slices.Contains(cols, c) {
			t.Errorf("trackers still has %s after down: %v", c, cols)
		}
	}
	if got := one(t, db, `SELECT slug || '|' || name FROM trackers`); got != "alpha|Alpha" {
		t.Errorf("trackers after down = %s, want alpha|Alpha", got)
	}
}
