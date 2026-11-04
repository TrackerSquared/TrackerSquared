package repository

import (
	"context"
	"slices"
	"testing"
)

// B57: listing every tracker's indexers returns all of each tracker's ids, not just the
// first.
func TestProwlarrGetListsEveryIndexer(t *testing.T) {
	db := newTestDB(t)
	repo := NewProwlarrRepository(db, &Transactor{db})
	ctx := context.Background()
	t1, t2 := seedTracker(t, db, "one", true), seedTracker(t, db, "two", true)
	for tr, ids := range map[int64][]int64{t1: {1, 2, 3}, t2: {7}} {
		for _, id := range ids {
			if _, err := db.Exec(`INSERT INTO prowlarr_indexers(tracker_id, prowlarr_id) VALUES (?, ?)`, tr, id); err != nil {
				t.Fatalf("insert: %v", err)
			}
		}
	}

	all, err := repo.Get(ctx)
	if err != nil {
		t.Fatalf("Get: %v", err)
	}
	for tr, want := range map[int64][]int64{t1: {1, 2, 3}, t2: {7}} {
		got := slices.Clone(all[tr].ProwlarrIDs)
		slices.Sort(got)
		if !slices.Equal(got, want) {
			t.Errorf("B57: tracker %d ids = %v, want %v", tr, got, want)
		}
	}

	one, err := repo.GetByTrackerID(ctx, t1)
	if err != nil {
		t.Fatalf("GetByTrackerID: %v", err)
	}
	if got := slices.Sorted(slices.Values(one.ProwlarrIDs)); !slices.Equal(got, []int64{1, 2, 3}) {
		t.Errorf("GetByTrackerID = %v, want [1 2 3]", got)
	}
}
