package service

import (
	"errors"
	"github.com/TrackerSquared/TrackerSquared/internal/domain"
	"testing"
	"time"
)

// bulkFixture: two trackers, each with points at base, base+1h, base+2h (api) and
// last_sync on its newest point.
type bulkFixture struct {
	*testApp
	t1, t2 string
}

func newBulkFixture(t *testing.T) *bulkFixture {
	t.Helper()
	a := newTestApp(t)
	f := &bulkFixture{testApp: a, t1: a.seedTracker("one", true).Slug, t2: a.seedTracker("two", true).Slug}
	for _, id := range []string{f.t1, f.t2} {
		for i := range 3 {
			a.seedPoint(&domain.DataPoint{
				TrackerSlug: id, Timestamp: baseTime.Add(time.Duration(i) * time.Hour), DataSource: domain.APISource,
				Upload: new(int64(100 * (i + 1))), Download: new(int64(10)),
			})
		}
		if err := a.trackerRepo.UpdateLastSync(a.ctx, id, baseTime.Add(2*time.Hour)); err != nil {
			t.Fatalf("UpdateLastSync: %v", err)
		}
	}
	return f
}

func pkOf(trackerSlug string, hours int) domain.DataPoint {
	return domain.DataPoint{TrackerSlug: trackerSlug, Timestamp: baseTime.Add(time.Duration(hours) * time.Hour), DataSource: domain.APISource}
}

func TestBulkDeleteRecomputesLastSyncPerTracker(t *testing.T) {
	f := newBulkFixture(t)
	t3 := f.seedTracker("three", true).Slug
	if err := f.trackerRepo.UpdateLastSync(f.ctx, t3, baseTime.Add(5*time.Hour)); err != nil {
		t.Fatalf("UpdateLastSync: %v", err)
	}

	// newest of t1 and the two newest of t2
	n, err := f.dataPoints.BulkDelete(f.ctx, []domain.DataPoint{pkOf(f.t1, 2), pkOf(f.t2, 2), pkOf(f.t2, 1)})
	if err != nil || n != 3 {
		t.Fatalf("BulkDelete = %d, %v; want 3, nil", n, err)
	}
	if got := f.lastSync(f.t1); !got.Equal(baseTime.Add(time.Hour)) {
		t.Errorf("t1 last_sync = %v, want %v", got, baseTime.Add(time.Hour))
	}
	if got := f.lastSync(f.t2); !got.Equal(baseTime) {
		t.Errorf("t2 last_sync = %v, want %v", got, baseTime)
	}
	if got := f.lastSync(t3); !got.Equal(baseTime.Add(5 * time.Hour)) {
		t.Errorf("untouched tracker last_sync = %v, want unchanged %v", got, baseTime.Add(5*time.Hour))
	}
}

func TestBulkClearFieldsLastSync(t *testing.T) {
	t.Run("newest point emptied and removed: last_sync falls back", func(t *testing.T) {
		f := newBulkFixture(t)
		if _, err := f.dataPoints.BulkClearFields(f.ctx, []domain.DataPoint{pkOf(f.t1, 2)}, []string{"upload", "download"}); err != nil {
			t.Fatalf("BulkClearFields: %v", err)
		}
		if got := f.lastSync(f.t1); !got.Equal(baseTime.Add(time.Hour)) {
			t.Errorf("last_sync = %v, want %v", got, baseTime.Add(time.Hour))
		}
	})
	t.Run("newest point keeps a field: last_sync unchanged", func(t *testing.T) {
		f := newBulkFixture(t)
		if _, err := f.dataPoints.BulkClearFields(f.ctx, []domain.DataPoint{pkOf(f.t1, 2)}, []string{"upload"}); err != nil {
			t.Fatalf("BulkClearFields: %v", err)
		}
		if got := f.lastSync(f.t1); !got.Equal(baseTime.Add(2 * time.Hour)) {
			t.Errorf("last_sync = %v, want %v", got, baseTime.Add(2*time.Hour))
		}
	})
}

func TestBulkChangeSourceMovesPerSourceLastSync(t *testing.T) {
	f := newBulkFixture(t)
	f.seedSource(f.t1, domain.APISource, 3600)
	f.seedSource(f.t1, domain.QuiSource, 3600)

	if _, err := f.dataPoints.BulkChangeSource(f.ctx, []domain.DataPoint{pkOf(f.t1, 2)}, domain.QuiSource); err != nil {
		t.Fatalf("BulkChangeSource: %v", err)
	}
	if got := f.lastSync(f.t1); !got.Equal(baseTime.Add(2 * time.Hour)) {
		t.Errorf("tracker last_sync = %v, want unchanged %v", got, baseTime.Add(2*time.Hour))
	}

	sources, err := f.sources.ListTrackerSources(f.ctx, f.t1)
	if err != nil {
		t.Fatalf("ListTrackerSources: %v", err)
	}
	want := map[domain.DataSource]time.Time{
		domain.APISource: baseTime.Add(time.Hour),
		domain.QuiSource: baseTime.Add(2 * time.Hour),
	}
	for _, s := range sources {
		if s.LastSync == nil || !s.LastSync.Equal(want[s.Source]) {
			t.Errorf("%s last_sync = %v, want %v", s.Source, s.LastSync, want[s.Source])
		}
	}
}

// One bad point anywhere in the batch leaves every table, including last_sync, as it was.
func TestBulkFailureChangesNothing(t *testing.T) {
	ops := map[string]func(f *bulkFixture, pts []domain.DataPoint) error{
		"delete": func(f *bulkFixture, pts []domain.DataPoint) error {
			_, err := f.dataPoints.BulkDelete(f.ctx, pts)
			return err
		},
		"clear_fields": func(f *bulkFixture, pts []domain.DataPoint) error {
			_, err := f.dataPoints.BulkClearFields(f.ctx, pts, []string{"upload", "download"})
			return err
		},
		"change_source": func(f *bulkFixture, pts []domain.DataPoint) error {
			_, err := f.dataPoints.BulkChangeSource(f.ctx, pts, domain.QuiSource)
			return err
		},
	}
	for name, op := range ops {
		t.Run(name, func(t *testing.T) {
			f := newBulkFixture(t)
			before := f.snapshotTables("data_points", "trackers")
			missing := pkOf(f.t2, 9)
			err := op(f, []domain.DataPoint{pkOf(f.t1, 2), missing, pkOf(f.t2, 2)})
			if !errors.Is(err, domain.ErrNotFound) {
				t.Errorf("err = %v, want ErrNotFound", err)
			}
			f.assertTablesUnchanged(before)
		})
	}
}
