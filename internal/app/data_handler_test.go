package app

import (
	"fmt"
	"github.com/TrackerSquared/TrackerSquared/internal/domain"
	"net/http"
	"net/url"
	"testing"
	"time"
)

var crudBase = time.Date(2026, 1, 1, 12, 0, 0, 0, time.UTC)

func dataURL(trackerSlug string, ts *time.Time, source string) string {
	q := url.Values{}
	if ts != nil {
		q.Set("timestamp", ts.Format(time.RFC3339))
	}
	if source != "" {
		q.Set("source", source)
	}
	u := fmt.Sprintf("/api/trackers/%s/data", trackerSlug)
	if len(q) > 0 {
		u += "?" + q.Encode()
	}
	return u
}

func point(trackerSlug string, ts time.Time, source domain.DataSource, upload int64) *domain.DataPoint {
	return &domain.DataPoint{TrackerSlug: trackerSlug, Timestamp: ts, DataSource: source, Upload: &upload, Download: new(int64(10))}
}

func TestPostDataPointStoresAndReadsBack(t *testing.T) {
	e := newTestEnv(t)
	tr := e.seedTracker("crud", true)

	assertStatus(t, e.do(http.MethodPost, dataURL(tr.Slug, nil, ""), map[string]any{"source": "api", "upload": 1234}), http.StatusNoContent)

	list := decodeJSON[[]domain.DataPoint](t, e.do(http.MethodGet, dataURL(tr.Slug, nil, ""), nil))
	if len(list) != 1 {
		t.Fatalf("listed %d points, want 1", len(list))
	}
	got := list[0]
	if got.DataSource != domain.APISource || got.Upload == nil || *got.Upload != 1234 || got.Download != nil {
		t.Errorf("stored point = %+v, want source api, upload 1234, download nil", got)
	}

	rec := e.do(http.MethodGet, dataURL(tr.Slug, &got.Timestamp, "api"), nil)
	assertStatus(t, rec, http.StatusOK)
	if one := decodeJSON[domain.DataPoint](t, rec); one.Upload == nil || *one.Upload != 1234 {
		t.Errorf("GET by key upload = %v, want 1234", one.Upload)
	}
}

// B5: a manual point must have a valid source.
func TestPostDataPointInvalidSourceIsBadRequest(t *testing.T) {
	for _, source := range []string{"", "aggregated", "carrier-pigeon"} {
		t.Run(fmt.Sprintf("source %q", source), func(t *testing.T) {
			e := newTestEnv(t)
			tr := e.seedTracker("crud", true)
			before := e.snapshotTables("data_points", "trackers")
			assertStatus(t, e.do(http.MethodPost, dataURL(tr.Slug, nil, ""), map[string]any{"source": source, "upload": 1}), http.StatusBadRequest)
			e.assertTablesUnchanged(before)
		})
	}
}

// B5: POST stamps the point with the current second, so two POSTs in the same second
// collide. Retries if the second ticks over mid-test.
func TestPostDataPointDuplicateIsConflict(t *testing.T) {
	for attempt := range 5 {
		e := newTestEnv(t)
		tr := e.seedTracker(fmt.Sprintf("dup%d", attempt), true)
		start := time.Now().UTC()
		first := e.do(http.MethodPost, dataURL(tr.Slug, nil, ""), map[string]any{"source": "api", "upload": 1})
		second := e.do(http.MethodPost, dataURL(tr.Slug, nil, ""), map[string]any{"source": "api", "upload": 2})
		if !start.Truncate(time.Second).Equal(time.Now().UTC().Truncate(time.Second)) {
			continue
		}
		assertStatus(t, first, http.StatusNoContent)
		if second.Code != http.StatusConflict {
			t.Errorf("B5: duplicate POST status = %d, want 409; body: %s", second.Code, second.Body)
		}
		if n := e.rowCount("data_points", "upload = 1"); n != 1 || e.rowCount("data_points", "") != 1 {
			t.Errorf("original point was not kept as the only row")
		}
		return
	}
	t.Skip("could not fit two requests into one wall-clock second")
}

// B5: a manually added point that is the newest becomes the tracker's last sync.
func TestPostDataPointAdvancesLastSync(t *testing.T) {
	e := newTestEnv(t)
	tr := e.seedTracker("crud", true)
	if err := e.trackerRepo.UpdateLastSync(e.ctx, tr.Slug, crudBase); err != nil {
		t.Fatalf("UpdateLastSync: %v", err)
	}
	before := time.Now().UTC().Truncate(time.Second)

	assertStatus(t, e.do(http.MethodPost, dataURL(tr.Slug, nil, ""), map[string]any{"source": "api", "upload": 1}), http.StatusNoContent)

	if got := e.mustTracker(tr.Slug).LastSync; got.Before(before) {
		t.Errorf("B5: last_sync = %v, want >= %v", got, before)
	}
}

// Decision 2: an inactive tracker accepts no new data, but its existing data can be cleaned up.
func TestInactiveTrackerData(t *testing.T) {
	// each subtest gets its own tracker so one failure can't leak into the next
	setup := func(t *testing.T) (*testEnv, *domain.Tracker) {
		e := newTestEnv(t)
		tr := e.seedTracker("old", false)
		e.seedPoint(point(tr.Slug, crudBase, domain.APISource, 1))
		e.seedPoint(point(tr.Slug, crudBase.Add(time.Hour), domain.APISource, 2))
		e.seedPoint(point(tr.Slug, crudBase.Add(2*time.Hour), domain.APISource, 3))
		if err := e.trackerRepo.UpdateLastSync(e.ctx, tr.Slug, crudBase.Add(2*time.Hour)); err != nil {
			t.Fatalf("UpdateLastSync: %v", err)
		}
		return e, tr
	}

	t.Run("B21 POST rejected", func(t *testing.T) {
		e, tr := setup(t)
		before := e.snapshotTables("data_points", "trackers")
		assertStatus(t, e.do(http.MethodPost, dataURL(tr.Slug, nil, ""), map[string]any{"source": "api", "upload": 1}), http.StatusConflict)
		e.assertTablesUnchanged(before)
	})
	t.Run("PUT allowed", func(t *testing.T) {
		e, tr := setup(t)
		ts := crudBase
		assertStatus(t, e.do(http.MethodPut, dataURL(tr.Slug, &ts, "api"), map[string]any{"upload": 10}), http.StatusNoContent)
	})
	t.Run("DELETE allowed and recomputes last_sync", func(t *testing.T) {
		e, tr := setup(t)
		ts := crudBase.Add(2 * time.Hour)
		assertStatus(t, e.do(http.MethodDelete, dataURL(tr.Slug, &ts, "api"), nil), http.StatusNoContent)
		if got := e.mustTracker(tr.Slug).LastSync; !got.Equal(crudBase.Add(time.Hour)) {
			t.Errorf("last_sync = %v, want %v", got, crudBase.Add(time.Hour))
		}
	})
	t.Run("bulk allowed", func(t *testing.T) {
		e, tr := setup(t)
		rec := e.do(http.MethodPost, "/api/data/bulk", map[string]any{
			"action": "delete", "points": []domain.DataPK{{TrackerSlug: tr.Slug, Timestamp: crudBase, DataSource: domain.APISource}},
		})
		assertStatus(t, rec, http.StatusOK)
	})
}

func TestGetDataPointByKey(t *testing.T) {
	e := newTestEnv(t)
	tr := e.seedTracker("crud", true)
	e.seedPoint(point(tr.Slug, crudBase, domain.APISource, 1))
	ts := crudBase

	assertStatus(t, e.do(http.MethodGet, dataURL(tr.Slug, &ts, ""), nil), http.StatusBadRequest)
	missing := crudBase.Add(time.Minute)
	assertStatus(t, e.do(http.MethodGet, dataURL(tr.Slug, &missing, "api"), nil), http.StatusNotFound)
	assertStatus(t, e.do(http.MethodGet, dataURL(tr.Slug, &ts, "qui"), nil), http.StatusNotFound)
}

func TestPutDataPoint(t *testing.T) {
	ts := crudBase

	t.Run("replaces every field", func(t *testing.T) {
		e := newTestEnv(t)
		tr := e.seedTracker("crud", true)
		e.seedPoint(point(tr.Slug, crudBase, domain.APISource, 1))

		assertStatus(t, e.do(http.MethodPut, dataURL(tr.Slug, &ts, "api"), map[string]any{"upload": 77, "seeding": 3}), http.StatusNoContent)

		dp, err := e.dataPointRepo.GetByPK(e.ctx, tr.Slug, crudBase, domain.APISource)
		if err != nil {
			t.Fatalf("GetByPK: %v", err)
		}
		if dp.Upload == nil || *dp.Upload != 77 || dp.Seeding == nil || *dp.Seeding != 3 {
			t.Errorf("upload/seeding = %v/%v, want 77/3", dp.Upload, dp.Seeding)
		}
		if dp.Download != nil {
			t.Errorf("download = %v, want NULL (not sent in a full replace)", *dp.Download)
		}
	})

	t.Run("missing point is not found", func(t *testing.T) {
		e := newTestEnv(t)
		tr := e.seedTracker("crud", true)
		e.seedPoint(point(tr.Slug, crudBase, domain.APISource, 1))
		before := e.snapshotTables("data_points")
		missing := crudBase.Add(time.Minute)
		assertStatus(t, e.do(http.MethodPut, dataURL(tr.Slug, &missing, "api"), map[string]any{"upload": 5}), http.StatusNotFound)
		e.assertTablesUnchanged(before)
	})

	t.Run("invalid source in query", func(t *testing.T) {
		e := newTestEnv(t)
		tr := e.seedTracker("crud", true)
		assertStatus(t, e.do(http.MethodPut, dataURL(tr.Slug, &ts, "aggregated"), map[string]any{"upload": 5}), http.StatusBadRequest)
	})

	// B15: key fields in the body that disagree with the query can't be honoured.
	for name, body := range map[string]map[string]any{
		"tracker_slug": {"tracker_slug": "other", "upload": 5},
		"timestamp":    {"timestamp": crudBase.Add(time.Hour), "upload": 5},
		"source":       {"source": "qui", "upload": 5},
	} {
		t.Run("B15 body "+name+" disagrees with query", func(t *testing.T) {
			e := newTestEnv(t)
			tr := e.seedTracker("crud", true)
			e.seedPoint(point(tr.Slug, crudBase, domain.APISource, 1))
			before := e.snapshotTables("data_points")
			assertStatus(t, e.do(http.MethodPut, dataURL(tr.Slug, &ts, "api"), body), http.StatusBadRequest)
			e.assertTablesUnchanged(before)
		})
	}
}

func TestDeleteDataPoint(t *testing.T) {
	ts := crudBase

	t.Run("removes only that point", func(t *testing.T) {
		e := newTestEnv(t)
		tr := e.seedTracker("crud", true)
		e.seedPoint(point(tr.Slug, crudBase, domain.APISource, 1))
		e.seedPoint(point(tr.Slug, crudBase, domain.QuiSource, 2))
		e.seedPoint(point(tr.Slug, crudBase.Add(time.Hour), domain.APISource, 3))

		assertStatus(t, e.do(http.MethodDelete, dataURL(tr.Slug, &ts, "api"), nil), http.StatusNoContent)
		if n := e.rowCount("data_points", ""); n != 2 {
			t.Errorf("rows left = %d, want 2", n)
		}
		if n := e.rowCount("data_points", "source = 'api' AND upload = 1"); n != 0 {
			t.Errorf("deleted point still present")
		}
	})

	t.Run("B4 missing point is not found", func(t *testing.T) {
		e := newTestEnv(t)
		tr := e.seedTracker("crud", true)
		e.seedPoint(point(tr.Slug, crudBase, domain.APISource, 1))
		before := e.snapshotTables("data_points", "trackers")
		missing := crudBase.Add(time.Minute)
		assertStatus(t, e.do(http.MethodDelete, dataURL(tr.Slug, &missing, "api"), nil), http.StatusNotFound)
		e.assertTablesUnchanged(before)
	})

	for name, u := range map[string]func(slug string) string{
		"no timestamp":   func(slug string) string { return dataURL(slug, nil, "api") },
		"no source":      func(slug string) string { return dataURL(slug, &ts, "") },
		"invalid source": func(slug string) string { return dataURL(slug, &ts, "aggregated") },
	} {
		t.Run(name, func(t *testing.T) {
			e := newTestEnv(t)
			tr := e.seedTracker("crud", true)
			e.seedPoint(point(tr.Slug, crudBase, domain.APISource, 1))
			before := e.snapshotTables("data_points")
			assertStatus(t, e.do(http.MethodDelete, u(tr.Slug), nil), http.StatusBadRequest)
			e.assertTablesUnchanged(before)
		})
	}
}

func TestDeleteDataPointRecomputesLastSync(t *testing.T) {
	older, latest := crudBase, crudBase.Add(time.Hour)
	tests := []struct {
		name   string
		points []time.Time
		delete time.Time
		want   time.Time // zero means cleared
	}{
		{"latest deleted falls back to next latest", []time.Time{older, latest}, latest, older},
		{"only point deleted clears last_sync", []time.Time{latest}, latest, time.Time{}},
		{"older point deleted leaves last_sync", []time.Time{older, latest}, older, latest},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			e := newTestEnv(t)
			tr := e.seedTracker("crud", true)
			for i, ts := range tt.points {
				e.seedPoint(point(tr.Slug, ts, domain.APISource, int64(i)))
			}
			if err := e.trackerRepo.UpdateLastSync(e.ctx, tr.Slug, latest); err != nil {
				t.Fatalf("UpdateLastSync: %v", err)
			}

			assertStatus(t, e.do(http.MethodDelete, dataURL(tr.Slug, &tt.delete, "api"), nil), http.StatusNoContent)
			if got := e.mustTracker(tr.Slug).LastSync; !got.Equal(tt.want) {
				t.Errorf("last_sync = %v, want %v", got, tt.want)
			}
		})
	}
}

func TestDataRoutesUnknownTrackerIsNotFound(t *testing.T) {
	e := newTestEnv(t)
	ts := crudBase
	routes := []struct {
		method, url string
		body        any
	}{
		{http.MethodGet, dataURL("missing", nil, ""), nil},
		{http.MethodGet, dataURL("missing", &ts, "api"), nil},
		{http.MethodPost, dataURL("missing", nil, ""), map[string]any{"source": "api", "upload": 1}},
		{http.MethodPut, dataURL("missing", &ts, "api"), map[string]any{"upload": 1}},
		{http.MethodDelete, dataURL("missing", &ts, "api"), nil},
	}
	for _, r := range routes {
		t.Run(r.method+" "+r.url, func(t *testing.T) {
			assertStatus(t, e.do(r.method, r.url, r.body), http.StatusNotFound)
		})
	}
}

func TestDeleteTrackerHTTP(t *testing.T) {
	e := newTestEnv(t)
	tr := e.seedTracker("bye", true)
	other := e.seedTracker("stay", true)
	before := e.snapshotTables("trackers")

	assertStatus(t, e.do(http.MethodDelete, "/api/trackers/missing", nil), http.StatusNotFound)
	assertStatus(t, e.do(http.MethodDelete, "/api/trackers/BYE", nil), http.StatusNotFound)
	e.assertTablesUnchanged(before)

	assertStatus(t, e.do(http.MethodDelete, "/api/trackers/bye", nil), http.StatusNoContent)
	if n := e.rowCount("trackers", "slug = ?", tr.Slug); n != 0 {
		t.Errorf("tracker deleted by slug still present")
	}
	if n := e.rowCount("trackers", "slug = ?", other.Slug); n != 1 {
		t.Errorf("other tracker was removed")
	}
}
