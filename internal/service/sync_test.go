package service

import (
	"errors"
	"fmt"
	"github.com/TrackerSquared/TrackerSquared/internal/domain"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"
)

// newFakeQui serves one instance with a tracker group "QuiTracker" (size 9000,
// 4 torrents, uploaded 5000).
func newFakeQui(t *testing.T) *httptest.Server {
	t.Helper()
	mux := http.NewServeMux()
	mux.HandleFunc("GET /api/instances", func(w http.ResponseWriter, r *http.Request) {
		fmt.Fprint(w, `[{"id":1}]`)
	})
	mux.HandleFunc("GET /api/instances/1/tracker-groups", func(w http.ResponseWriter, r *http.Request) {
		fmt.Fprint(w, `{"groups":[{"group":"QuiTracker","torrents":4,"size":9000,"uploaded":5000},{"group":"Other","torrents":0,"size":0,"uploaded":0}]}`)
	})
	srv := httptest.NewServer(mux)
	t.Cleanup(srv.Close)
	return srv
}

// A qui sync stores a qui point holding only the metrics the link asks for.
func TestSyncQuiStoresOnlySelectedMetrics(t *testing.T) {
	quiSrv := newFakeQui(t)
	a := newTestApp(t, withQui(quiSrv.URL, "qui-key"))
	tr := a.seedTracker("qui", true)
	a.seedSource(tr.Slug, domain.QuiSource, 3600)
	if err := a.qui.AddTrackerQui(a.ctx, tr.Slug, domain.QuiTracker{
		GroupName:   "QuiTracker",
		SyncMetrics: []string{"seeding"},
	}); err != nil {
		t.Fatalf("AddTrackerQui: %v", err)
	}

	before := time.Now().UTC()
	if err := a.sync.SyncTrackerStats(a.ctx, tr.Slug, domain.QuiSource); err != nil {
		t.Fatalf("sync: %v", err)
	}
	after := time.Now().UTC()

	points, err := a.dataPointRepo.List(a.ctx, domain.DataPointFilter{TrackerSlug: &tr.Slug, To: after.Add(time.Minute), Order: "DESC", Resolution: "raw"})
	if err != nil {
		t.Fatalf("List: %v", err)
	}
	if len(points) != 1 {
		t.Fatalf("points = %d, want 1", len(points))
	}
	dp := points[0]
	if dp.DataSource != domain.QuiSource {
		t.Errorf("source = %s, want qui", dp.DataSource)
	}
	if dp.Seeding == nil || *dp.Seeding != 4 {
		t.Errorf("seeding = %v, want 4", dp.Seeding)
	}
	if dp.Seedsize != nil {
		t.Errorf("seedsize = %v, want nil (not selected)", dp.Seedsize)
	}
	if dp.Upload != nil || dp.Download != nil {
		t.Errorf("upload/download = %v/%v, want nil (qui never supplies them)", dp.Upload, dp.Download)
	}
	assertNear(t, "timestamp", dp.Timestamp, before, after)
}

func TestSyncQuiWithoutLinkIsNotConfigured(t *testing.T) {
	quiSrv := newFakeQui(t)
	a := newTestApp(t, withQui(quiSrv.URL, "qui-key"))
	tr := a.seedTracker("qui", true)
	a.seedSource(tr.Slug, domain.QuiSource, 3600)
	before := a.snapshotTables(mutableTables...)

	err := a.sync.SyncTrackerStats(a.ctx, tr.Slug, domain.QuiSource)
	if !errors.Is(err, domain.ErrNotConfigured) {
		t.Errorf("B35: err = %v, want ErrNotConfigured (a qui source with no qui link is unconfigured, not missing)", err)
	}
	a.assertTablesUnchanged(before)
}

// B32: syncing qui again while its cache is still fresh gives the same data with the same
// polled_at; that sync succeeds quietly without a new row or a notification.
func TestSyncQuiFromCacheIsSkippedQuietly(t *testing.T) {
	quiSrv := newFakeQui(t)
	a := newTestApp(t, withQui(quiSrv.URL, "qui-key"))
	tr := a.seedTracker("qui", true)
	a.seedSource(tr.Slug, domain.QuiSource, 3600)
	if err := a.qui.AddTrackerQui(a.ctx, tr.Slug, domain.QuiTracker{GroupName: "QuiTracker", SyncMetrics: []string{"seedsize"}}); err != nil {
		t.Fatalf("AddTrackerQui: %v", err)
	}
	id := tr.Slug
	if err := a.sync.SyncTrackerStats(a.ctx, id, domain.QuiSource); err != nil {
		t.Fatalf("first sync: %v", err)
	}
	before := a.snapshotTables(mutableTables...)

	// a second later, so a fresh timestamp would not collide with the first row
	time.Sleep(1100 * time.Millisecond)
	if err := a.sync.SyncTrackerStats(a.ctx, id, domain.QuiSource); err != nil {
		t.Errorf("B32: second sync from cache = %v, want nil", err)
	}
	a.assertTablesUnchanged(before)
	if n := len(a.shoutrrr.Sent()); n != 0 {
		t.Errorf("B32: %d notifications sent, want 0", n)
	}
}

// B46: a qui link whose group qui doesn't report fails the sync and stores nothing.
func TestSyncQuiMissingGroupFails(t *testing.T) {
	quiSrv := newFakeQui(t)
	a := newTestApp(t, withQui(quiSrv.URL, "qui-key"))
	tr := a.seedTracker("qui", true)
	a.seedSource(tr.Slug, domain.QuiSource, 3600)
	if err := a.qui.AddTrackerQui(a.ctx, tr.Slug, domain.QuiTracker{GroupName: "Missing", SyncMetrics: []string{"seedsize"}}); err != nil {
		t.Fatalf("AddTrackerQui: %v", err)
	}
	before := a.snapshotTables(mutableTables...)
	if err := a.sync.SyncTrackerStats(a.ctx, tr.Slug, domain.QuiSource); err == nil {
		t.Errorf("B46: sync = nil, want an error")
	}
	a.assertTablesUnchanged(before)
}
