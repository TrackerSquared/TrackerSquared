package repository

import (
	"context"
	"errors"
	"slices"
	"testing"

	"github.com/TrackerSquared/TrackerSquared/internal/domain"
)

// The group name is stored and read back exactly as given, through both Create and
// Update, so a sync looks up the same name the user picked.
func TestQuiRepositoryRoundTripsGroupName(t *testing.T) {
	db := newTestDB(t)
	repo := NewQuiRepository(db)
	ctx := context.Background()
	slug := seedTracker(t, db, "one", true)

	if err := repo.Create(ctx, domain.QuiTracker{TrackerSlug: slug, GroupName: "Alpha", SyncMetrics: []string{"seedsize"}}); err != nil {
		t.Fatalf("Create: %v", err)
	}
	got, err := repo.GetByTrackerSlug(ctx, slug)
	if err != nil {
		t.Fatalf("Get after Create: %v", err)
	}
	if got.TrackerSlug != slug || got.GroupName != "Alpha" || !slices.Equal(got.SyncMetrics, []string{"seedsize"}) {
		t.Errorf("after Create = %+v, want group Alpha with seedsize", got)
	}

	if err := repo.Update(ctx, domain.QuiTracker{TrackerSlug: slug, GroupName: `Beta "HD"`, SyncMetrics: []string{"seedsize", "seeding"}}); err != nil {
		t.Fatalf("Update: %v", err)
	}
	got, err = repo.GetByTrackerSlug(ctx, slug)
	if err != nil {
		t.Fatalf("Get after Update: %v", err)
	}
	if got.GroupName != `Beta "HD"` {
		t.Errorf("group after Update = %q, want %q", got.GroupName, `Beta "HD"`)
	}
	if !slices.Equal(got.SyncMetrics, []string{"seedsize", "seeding"}) {
		t.Errorf("metrics after Update = %v, want [seedsize seeding]", got.SyncMetrics)
	}

	// what's in the column is the bare name, not JSON
	var raw string
	if err := db.QueryRow(`SELECT group_name FROM qui_trackers WHERE tracker_slug = ?`, slug).Scan(&raw); err != nil {
		t.Fatalf("read column: %v", err)
	}
	if raw != `Beta "HD"` {
		t.Errorf("stored group_name = %q, want %q", raw, `Beta "HD"`)
	}
}

func TestQuiRepositoryMissingAndConflict(t *testing.T) {
	db := newTestDB(t)
	repo := NewQuiRepository(db)
	ctx := context.Background()
	slug := seedTracker(t, db, "one", true)

	if _, err := repo.GetByTrackerSlug(ctx, slug); !errors.Is(err, domain.ErrNotFound) {
		t.Errorf("Get with no link: err = %v, want ErrNotFound", err)
	}
	if err := repo.Update(ctx, domain.QuiTracker{TrackerSlug: slug, GroupName: "A", SyncMetrics: []string{"seedsize"}}); !errors.Is(err, domain.ErrNotFound) {
		t.Errorf("Update with no link: err = %v, want ErrNotFound", err)
	}
	if err := repo.Delete(ctx, slug); !errors.Is(err, domain.ErrNotFound) {
		t.Errorf("Delete with no link: err = %v, want ErrNotFound", err)
	}

	link := domain.QuiTracker{TrackerSlug: slug, GroupName: "A", SyncMetrics: []string{"seedsize"}}
	if err := repo.Create(ctx, link); err != nil {
		t.Fatalf("Create: %v", err)
	}
	if err := repo.Create(ctx, link); !errors.Is(err, domain.ErrConflict) {
		t.Errorf("second Create: err = %v, want ErrConflict", err)
	}
}
