package repository

import (
	"context"
	"errors"
	"github.com/TrackerSquared/TrackerSquared/internal/domain"
	"testing"
)

func TestSourcesEnableAndList(t *testing.T) {
	db := newTestDB(t)
	repo := NewSourcesRepository(db)
	ctx := context.Background()
	t1, t2 := seedTracker(t, db, "one", true), seedTracker(t, db, "two", true)

	for _, s := range []struct {
		tracker string
		source  domain.DataSource
		freq    int64
	}{{t1, domain.APISource, 600}, {t1, domain.UserscriptSource, 86400}, {t2, domain.QuiSource, 7200}} {
		if err := repo.EnableSource(ctx, s.tracker, s.source, s.freq); err != nil {
			t.Fatalf("EnableSource(%s, %s): %v", s.tracker, s.source, err)
		}
	}

	got, err := repo.ListByTracker(ctx, t1)
	if err != nil {
		t.Fatalf("ListByTracker: %v", err)
	}
	want := map[domain.DataSource]int64{domain.APISource: 600, domain.UserscriptSource: 86400}
	if len(got) != len(want) {
		t.Fatalf("t1 sources = %d, want %d", len(got), len(want))
	}
	for _, s := range got {
		if int64(s.Frequency) != want[s.Source] {
			t.Errorf("%s frequency = %d, want %d", s.Source, s.Frequency, want[s.Source])
		}
	}

	all, err := repo.List(ctx)
	if err != nil {
		t.Fatalf("List: %v", err)
	}
	if len(all[t1]) != 2 || len(all[t2]) != 1 || all[t2][0].Source != domain.QuiSource {
		t.Errorf("List = %v, want 2 sources for t1 and qui for t2", all)
	}
}

func TestSourcesEnableTwiceIsConflict(t *testing.T) {
	db := newTestDB(t)
	repo := NewSourcesRepository(db)
	tr := seedTracker(t, db, "one", true)
	seedSource(t, db, tr, domain.APISource, 600)
	before := snapshotTables(t, db, "tracker_sources")

	err := repo.EnableSource(context.Background(), tr, domain.APISource, 1200)
	if !errors.Is(err, domain.ErrConflict) {
		t.Errorf("err = %v, want ErrConflict", err)
	}
	assertTablesUnchanged(t, db, before)
}

func TestSourcesEnableRejectsUnknownSource(t *testing.T) {
	db := newTestDB(t)
	tr := seedTracker(t, db, "one", true)
	if err := NewSourcesRepository(db).EnableSource(context.Background(), tr, domain.DataSource("ftp"), 600); err == nil {
		t.Errorf("EnableSource(ftp) succeeded, want an error")
	}
	if n := rowCount(t, db, "tracker_sources", ""); n != 0 {
		t.Errorf("sources = %d, want 0", n)
	}
}

func TestSourcesUpdate(t *testing.T) {
	db := newTestDB(t)
	repo := NewSourcesRepository(db)
	ctx := context.Background()
	tr := seedTracker(t, db, "one", true)
	seedSource(t, db, tr, domain.APISource, 600)

	if err := repo.Update(ctx, tr, domain.APISource, 1800); err != nil {
		t.Fatalf("Update: %v", err)
	}
	if n := rowCount(t, db, "tracker_sources", "tracker_slug = ? AND source = ? AND frequency = 1800", tr, domain.APISource); n != 1 {
		t.Errorf("updated rows = %d, want 1", n)
	}

	before := snapshotTables(t, db, "tracker_sources")
	if err := repo.Update(ctx, tr, domain.QuiSource, 1800); !errors.Is(err, domain.ErrNotFound) {
		t.Errorf("Update of a source that isn't enabled = %v, want ErrNotFound", err)
	}
	assertTablesUnchanged(t, db, before)
}

func TestSourcesDisable(t *testing.T) {
	db := newTestDB(t)
	repo := NewSourcesRepository(db)
	ctx := context.Background()
	t1, t2 := seedTracker(t, db, "one", true), seedTracker(t, db, "two", true)
	seedSource(t, db, t1, domain.APISource, 600)
	seedSource(t, db, t1, domain.QuiSource, 600)
	seedSource(t, db, t2, domain.APISource, 600)

	if err := repo.DisableSource(ctx, t1, domain.APISource); err != nil {
		t.Fatalf("DisableSource: %v", err)
	}
	if n := rowCount(t, db, "tracker_sources", "tracker_slug = ? AND source = ?", t1, domain.APISource); n != 0 {
		t.Errorf("disabled source still present")
	}
	if n := rowCount(t, db, "tracker_sources", ""); n != 2 {
		t.Errorf("other sources = %d, want 2", n)
	}

	// Disabling a source that isn't enabled is not an error (decision 8).
	before := snapshotTables(t, db, "tracker_sources")
	if err := repo.DisableSource(ctx, t1, domain.UserscriptSource); err != nil {
		t.Errorf("DisableSource of a source that isn't enabled = %v, want nil", err)
	}
	assertTablesUnchanged(t, db, before)
}
