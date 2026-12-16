package service

import (
	"fmt"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/TrackerSquared/TrackerSquared/internal/domain"
	"github.com/TrackerSquared/TrackerSquared/internal/platform/units"
)

// seedAPITracker serves body from a fake tracker at /api/user and adds a tracker whose
// definition reads seeding plus the given custom metrics from it.
func (a *testApp) seedAPITracker(slug, body string, custom []domain.CustomField) *domain.Tracker {
	a.t.Helper()
	mux := http.NewServeMux()
	mux.HandleFunc("GET /api/user", func(w http.ResponseWriter, r *http.Request) {
		fmt.Fprint(w, body)
	})
	srv := httptest.NewServer(mux)
	a.t.Cleanup(srv.Close)

	defs := make(map[string]domain.CustomMetricDef, len(custom))
	for _, c := range custom {
		defs[c.Key] = domain.CustomMetricDef{Type: c.Type}
	}
	a.addDefinition(&domain.Definition{
		Slug:          slug,
		Name:          "tracker " + slug,
		DefaultURLs:   []string{srv.URL},
		CustomMetrics: defs,
		Steps: []domain.StepsDef{{
			Name:    "stats",
			Request: domain.RequestDef{Path: "/api/user"},
			Response: domain.ResponseDef{
				Seeding:       &domain.FieldExtractor{Path: []string{"seeding"}},
				CustomMetrics: custom,
			},
		}},
	})
	tr := a.seedTrackerWithURL(slug, srv.URL, true)
	a.seedCreds(domain.Credentials{TrackerSlug: tr.Slug, APIKey: "key"})
	a.seedSource(tr.Slug, domain.APISource, 3600)
	return tr
}

// An API sync stores the data point and every custom metric the definition reads,
// whatever the metric's type.
func TestSyncAPIStoresCustomMetrics(t *testing.T) {
	a := newTestApp(t)
	tr := a.seedAPITracker("api",
		`{"seeding": 3, "adoptions": 7, "karma": "12.5", "bonusUpload": "2 GiB"}`,
		[]domain.CustomField{
			{Key: "adoptions", Type: domain.IntMT, FieldExtractor: domain.FieldExtractor{Path: []string{"adoptions"}}},
			{Key: "karma", Type: domain.FloatMT, FieldExtractor: domain.FieldExtractor{Path: []string{"karma"}}},
			{Key: "bonusUpload", Type: domain.ByteMT, FieldExtractor: domain.FieldExtractor{Path: []string{"bonusUpload"}}},
		})

	if err := a.sync.SyncTrackerStats(a.ctx, tr.Slug, domain.APISource); err != nil {
		t.Fatalf("sync: %v", err)
	}

	if n := a.rowCount("data_points", "tracker_slug = ? AND source = ?", tr.Slug, domain.APISource); n != 1 {
		t.Errorf("api data points = %d, want 1", n)
	}
	got, err := a.custom.GetTrackerMetrics(a.ctx, tr.Slug)
	if err != nil {
		t.Fatalf("GetTrackerMetrics: %v", err)
	}
	want := map[string]any{"adoptions": 7, "karma": 12.5, "bonusUpload": int64(units.ByteSize(2 << 30))}
	for k, v := range want {
		if got[k] != v {
			t.Errorf("%s = %#v, want %#v", k, got[k], v)
		}
	}
}

// A custom metric the tracker leaves out (or nulls) does not stop the sync: the data
// point is stored and the previous value of that metric is kept.
func TestSyncAPIUnreadableCustomMetricKeepsDataPoint(t *testing.T) {
	a := newTestApp(t)
	tr := a.seedAPITracker("api", `{"seeding": 3, "adoptions": null}`,
		[]domain.CustomField{
			{Key: "adoptions", Type: domain.IntMT, FieldExtractor: domain.FieldExtractor{Path: []string{"adoptions"}}},
		})
	if err := a.custom.Upsert(a.ctx, tr.Slug, "adoptions", 5, tr.Definition.CustomMetrics); err != nil {
		t.Fatalf("seed custom metric: %v", err)
	}

	if err := a.sync.SyncTrackerStats(a.ctx, tr.Slug, domain.APISource); err != nil {
		t.Fatalf("sync: %v", err)
	}

	if n := a.rowCount("data_points", "tracker_slug = ?", tr.Slug); n != 1 {
		t.Errorf("data points = %d, want 1", n)
	}
	got, err := a.custom.GetTrackerMetrics(a.ctx, tr.Slug)
	if err != nil {
		t.Fatalf("GetTrackerMetrics: %v", err)
	}
	if got["adoptions"] != 5 {
		t.Errorf("adoptions = %#v, want 5 (unchanged)", got["adoptions"])
	}
}
