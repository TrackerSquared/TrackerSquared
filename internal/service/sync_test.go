package service

import (
	"errors"
	"fmt"
	"github.com/TrackerSquared/TrackerSquared/internal/domain"
	"net/http"
	"net/http/httptest"
	"strconv"
	"testing"
	"time"
)

// newFakeQui serves one instance whose torrents report transfers for host
// "qui-tracker.example" (upload 5000, download 2000, size 9000, 4 torrents).
func newFakeQui(t *testing.T) *httptest.Server {
	t.Helper()
	mux := http.NewServeMux()
	mux.HandleFunc("GET /api/instances", func(w http.ResponseWriter, r *http.Request) {
		fmt.Fprint(w, `[{"id":1}]`)
	})
	mux.HandleFunc("GET /api/instances/1/torrents", func(w http.ResponseWriter, r *http.Request) {
		fmt.Fprint(w, `{"counts":{"trackerTransfers":{"qui-tracker.example":{"uploaded":5000,"downloaded":2000,"totalSize":9000,"count":4}}}}`)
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
	a.seedSource(tr.ID, domain.QuiSource, 3600)
	if err := a.qui.AddTrackerQui(a.ctx, tr.ID, domain.QuiTracker{
		TrackerUrls: []string{"qui-tracker.example"},
		SyncMetrics: []string{"upload", "seeding"},
	}); err != nil {
		t.Fatalf("AddTrackerQui: %v", err)
	}

	before := time.Now().UTC()
	if err := a.sync.SyncTrackerStatsByID(a.ctx, strconv.FormatInt(tr.ID, 10), domain.QuiSource); err != nil {
		t.Fatalf("sync: %v", err)
	}
	after := time.Now().UTC()

	points, err := a.dataPointRepo.List(a.ctx, domain.DataPointFilter{TrackerID: &tr.ID, To: after.Add(time.Minute), Order: "DESC", Resolution: "raw"})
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
	if dp.Upload == nil || *dp.Upload != 5000 || dp.Seeding == nil || *dp.Seeding != 4 {
		t.Errorf("upload/seeding = %v/%v, want 5000/4", dp.Upload, dp.Seeding)
	}
	if dp.Download != nil || dp.Seedsize != nil {
		t.Errorf("download/seedsize = %v/%v, want nil (not selected)", dp.Download, dp.Seedsize)
	}
	assertNear(t, "timestamp", dp.Timestamp, before, after)
}

func TestSyncQuiWithoutLinkIsNotConfigured(t *testing.T) {
	quiSrv := newFakeQui(t)
	a := newTestApp(t, withQui(quiSrv.URL, "qui-key"))
	tr := a.seedTracker("qui", true)
	a.seedSource(tr.ID, domain.QuiSource, 3600)
	before := a.snapshotTables(mutableTables...)

	err := a.sync.SyncTrackerStatsByID(a.ctx, strconv.FormatInt(tr.ID, 10), domain.QuiSource)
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
	a.seedSource(tr.ID, domain.QuiSource, 3600)
	if err := a.qui.AddTrackerQui(a.ctx, tr.ID, domain.QuiTracker{TrackerUrls: []string{"qui-tracker.example"}, SyncMetrics: []string{"upload"}}); err != nil {
		t.Fatalf("AddTrackerQui: %v", err)
	}
	id := strconv.FormatInt(tr.ID, 10)
	if err := a.sync.SyncTrackerStatsByID(a.ctx, id, domain.QuiSource); err != nil {
		t.Fatalf("first sync: %v", err)
	}
	before := a.snapshotTables(mutableTables...)

	// a second later, so a fresh timestamp would not collide with the first row
	time.Sleep(1100 * time.Millisecond)
	if err := a.sync.SyncTrackerStatsByID(a.ctx, id, domain.QuiSource); err != nil {
		t.Errorf("B32: second sync from cache = %v, want nil", err)
	}
	a.assertTablesUnchanged(before)
	if n := len(a.shoutrrr.Sent()); n != 0 {
		t.Errorf("B32: %d notifications sent, want 0", n)
	}
}

// B46: a qui link whose tracker URL qui doesn't report fails the sync and stores nothing.
func TestSyncQuiMissingTrackerURLFails(t *testing.T) {
	quiSrv := newFakeQui(t)
	a := newTestApp(t, withQui(quiSrv.URL, "qui-key"))
	tr := a.seedTracker("qui", true)
	a.seedSource(tr.ID, domain.QuiSource, 3600)
	if err := a.qui.AddTrackerQui(a.ctx, tr.ID, domain.QuiTracker{TrackerUrls: []string{"missing.example"}, SyncMetrics: []string{"upload"}}); err != nil {
		t.Fatalf("AddTrackerQui: %v", err)
	}
	before := a.snapshotTables(mutableTables...)
	if err := a.sync.SyncTrackerStatsByID(a.ctx, strconv.FormatInt(tr.ID, 10), domain.QuiSource); err == nil {
		t.Errorf("B46: sync = nil, want an error")
	}
	a.assertTablesUnchanged(before)
}
