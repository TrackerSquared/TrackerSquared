package service

import (
	"slices"
	"testing"
)

// prowlarrIDs returns the tracker's linked indexer ids, sorted.
func (a *testApp) prowlarrIDs(slug string) []int64 {
	a.t.Helper()
	got, err := a.prowlarr.GetTrackerIndexers(a.ctx, slug)
	if err != nil {
		a.t.Fatalf("GetTrackerIndexers(%s): %v", slug, err)
	}
	return slices.Sorted(slices.Values(got.ProwlarrIDs))
}

func TestProwlarrPutTrackerReplacesLinks(t *testing.T) {
	a := newTestApp(t)
	tr := a.seedTracker("one", true)
	if err := a.prowlarr.AddTracker(a.ctx, tr.Slug, []int64{1, 2}); err != nil {
		t.Fatalf("AddTracker: %v", err)
	}

	if err := a.prowlarr.PutTracker(a.ctx, tr.Slug, []int64{3, 4}); err != nil {
		t.Fatalf("PutTracker: %v", err)
	}
	if got := a.prowlarrIDs(tr.Slug); !slices.Equal(got, []int64{3, 4}) {
		t.Errorf("ids = %v, want [3 4]", got)
	}
}

func TestProwlarrPutTrackerWithNoExistingLinks(t *testing.T) {
	a := newTestApp(t)
	tr := a.seedTracker("one", true)

	if err := a.prowlarr.PutTracker(a.ctx, tr.Slug, []int64{5}); err != nil {
		t.Fatalf("PutTracker: %v", err)
	}
	if got := a.prowlarrIDs(tr.Slug); !slices.Equal(got, []int64{5}) {
		t.Errorf("ids = %v, want [5]", got)
	}
}

func TestProwlarrPutTrackerEmptyClearsLinks(t *testing.T) {
	a := newTestApp(t)
	tr := a.seedTracker("one", true)
	if err := a.prowlarr.AddTracker(a.ctx, tr.Slug, []int64{1, 2}); err != nil {
		t.Fatalf("AddTracker: %v", err)
	}

	if err := a.prowlarr.PutTracker(a.ctx, tr.Slug, []int64{}); err != nil {
		t.Fatalf("PutTracker: %v", err)
	}
	if got := a.prowlarrIDs(tr.Slug); len(got) != 0 {
		t.Errorf("ids = %v, want none", got)
	}
}

// A replace that fails part way must leave the old links in place, not delete them.
func TestProwlarrPutTrackerFailureKeepsOldLinks(t *testing.T) {
	a := newTestApp(t)
	tr := a.seedTracker("one", true)
	if err := a.prowlarr.AddTracker(a.ctx, tr.Slug, []int64{1, 2}); err != nil {
		t.Fatalf("AddTracker: %v", err)
	}

	// The repeated id makes the insert fail after the delete has run.
	if err := a.prowlarr.PutTracker(a.ctx, tr.Slug, []int64{3, 3}); err == nil {
		t.Fatal("PutTracker with a repeated id: want an error, got nil")
	}
	if got := a.prowlarrIDs(tr.Slug); !slices.Equal(got, []int64{1, 2}) {
		t.Errorf("after failed PutTracker ids = %v, want [1 2] unchanged", got)
	}
}

// Replacing one tracker's links leaves other trackers' links alone.
func TestProwlarrPutTrackerLeavesOtherTrackers(t *testing.T) {
	a := newTestApp(t)
	one, two := a.seedTracker("one", true), a.seedTracker("two", true)
	if err := a.prowlarr.AddTracker(a.ctx, one.Slug, []int64{1}); err != nil {
		t.Fatalf("AddTracker(one): %v", err)
	}
	if err := a.prowlarr.AddTracker(a.ctx, two.Slug, []int64{1, 7}); err != nil {
		t.Fatalf("AddTracker(two): %v", err)
	}

	if err := a.prowlarr.PutTracker(a.ctx, one.Slug, []int64{9}); err != nil {
		t.Fatalf("PutTracker: %v", err)
	}
	if got := a.prowlarrIDs(two.Slug); !slices.Equal(got, []int64{1, 7}) {
		t.Errorf("tracker two ids = %v, want [1 7]", got)
	}
}
