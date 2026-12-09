package repository

import (
	"context"
	"database/sql"
	"errors"
	"github.com/TrackerSquared/TrackerSquared/internal/domain"
	"testing"
)

// childTables are every table holding rows owned by a tracker.
var childTables = []string{
	"data_points", "tracker_sources", "credentials", "targets", "qui_trackers",
	"prowlarr_indexers", "automations_trackers", "tracker_custom_metrics",
	"user_group_events", "notifications", "tracker_events",
}

// seedTrackerChildren gives the tracker exactly one row in every child table, linking it
// to the shared automation.
func seedTrackerChildren(t *testing.T, db *sql.DB, trackerSlug string, automationID int64) {
	t.Helper()
	ts := baseTime.Format("2006-01-02 15:04:05")
	seedSource(t, db, trackerSlug, domain.APISource, 3600)
	seedCreds(t, db, domain.Credentials{TrackerSlug: trackerSlug, APIKey: "k"})
	seedTarget(t, db, trackerSlug, domain.UserGroupTarget, "Member")
	for _, stmt := range []struct {
		query string
		args  []any
	}{
		{`INSERT INTO data_points (tracker_slug, timestamp, source, upload) VALUES (?, ?, 'api', 1)`, []any{trackerSlug, ts}},
		{`INSERT INTO qui_trackers (tracker_slug, group_name, sync_metrics) VALUES (?, 'Group', '[]')`, []any{trackerSlug}},
		{`INSERT INTO prowlarr_indexers (tracker_slug, prowlarr_id) VALUES (?, 7)`, []any{trackerSlug}},
		{`INSERT INTO automations_trackers (tracker_slug, automation_id, last_triggered) VALUES (?, ?, ?)`, []any{trackerSlug, automationID, ts}},
		{`INSERT INTO tracker_custom_metrics (tracker_slug, metric_key, value, type) VALUES (?, 'k', '1', 'int')`, []any{trackerSlug}},
		{`INSERT INTO user_group_events (tracker_slug, to_group, event_type) VALUES (?, 'User', 'initial')`, []any{trackerSlug}},
		{`INSERT INTO notifications (tracker_slug, type, title, message) VALUES (?, 'info', 't', 'm')`, []any{trackerSlug}},
		{`INSERT INTO tracker_events (tracker_slug, kind, state, starts_at, ends_at) VALUES (?, 'freeleech', 'active', ?, ?)`, []any{trackerSlug, ts, ts}},
	} {
		if _, err := db.Exec(stmt.query, stmt.args...); err != nil {
			t.Fatalf("seed %q: %v", stmt.query, err)
		}
	}
}

func TestTrackerDeleteCascades(t *testing.T) {
	ctx := context.Background()
	db := newTestDB(t)
	repo := NewTrackerRepository(db)

	res, err := db.Exec(`INSERT INTO automations (name, triggers, actions) VALUES ('shared', '{}', '[]')`)
	if err != nil {
		t.Fatalf("seed automation: %v", err)
	}
	automationID, _ := res.LastInsertId()

	gone := seedTracker(t, db, "gone", true)
	kept := seedTracker(t, db, "kept", true)
	seedTrackerChildren(t, db, gone, automationID)
	seedTrackerChildren(t, db, kept, automationID)

	if err := repo.Delete(ctx, gone); err != nil {
		t.Fatalf("Delete: %v", err)
	}

	if n := rowCount(t, db, "trackers", "slug = ?", gone); n != 0 {
		t.Errorf("deleted tracker still present")
	}
	for _, table := range childTables {
		if n := rowCount(t, db, table, "tracker_slug = ?", gone); n != 0 {
			t.Errorf("B1: %s still has %d rows for the deleted tracker", table, n)
		}
		if n := rowCount(t, db, table, "tracker_slug = ?", kept); n != 1 {
			t.Errorf("%s has %d rows for the other tracker, want 1", table, n)
		}
	}
	// the automation is shared, so only the deleted tracker's link goes, not the automation
	if n := rowCount(t, db, "automations", "id = ?", automationID); n != 1 {
		t.Errorf("shared automation was deleted along with one of its trackers")
	}
}

func TestTrackerDeleteUnknownIsNotFoundAndChangesNothing(t *testing.T) {
	db := newTestDB(t)
	repo := NewTrackerRepository(db)
	id := seedTracker(t, db, "abc", true)
	seedSource(t, db, id, domain.APISource, 3600)
	before := snapshotTables(t, db, "trackers", "tracker_sources")

	err := repo.Delete(context.Background(), id+"-missing")
	if !errors.Is(err, domain.ErrNotFound) {
		t.Errorf("Delete(unknown) = %v, want ErrNotFound", err)
	}
	assertTablesUnchanged(t, db, before)
}
