package service

import (
	"errors"
	"testing"

	"github.com/TrackerSquared/TrackerSquared/internal/domain"
	"github.com/TrackerSquared/TrackerSquared/internal/platform/units"
)

var customDefs = map[string]domain.CustomMetricDef{
	"adoptions":   {Type: domain.IntMT},
	"karma":       {Type: domain.FloatMT},
	"bonusUpload": {Type: domain.ByteMT},
}

// Values arrive either from the tracker client (int, float64, units.ByteSize) or from
// decoded JSON (float64). Each is stored and read back as the metric's type.
func TestCustomMetricUpsertRoundTrip(t *testing.T) {
	tests := []struct {
		name string
		key  string
		in   any
		want any
	}{
		{"int from tracker client", "adoptions", 7, 7},
		{"int from json", "adoptions", float64(7), 7},
		{"float", "karma", 12.5, 12.5},
		{"bytes from tracker client", "bonusUpload", units.ByteSize(2 << 30), int64(2 << 30)},
		{"bytes as int64", "bonusUpload", int64(1024), int64(1024)},
		{"bytes from json", "bonusUpload", float64(1024), int64(1024)},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			a := newTestApp(t)
			tr := a.seedTracker("t", true)
			if err := a.custom.Upsert(a.ctx, tr.Slug, tt.key, tt.in, customDefs); err != nil {
				t.Fatalf("Upsert(%#v): %v", tt.in, err)
			}
			got, err := a.custom.GetTrackerMetrics(a.ctx, tr.Slug)
			if err != nil {
				t.Fatalf("GetTrackerMetrics: %v", err)
			}
			if got[tt.key] != tt.want {
				t.Errorf("%s = %#v, want %#v", tt.key, got[tt.key], tt.want)
			}
		})
	}
}

// Upserting again replaces the stored value rather than adding a second one.
func TestCustomMetricUpsertReplaces(t *testing.T) {
	a := newTestApp(t)
	tr := a.seedTracker("t", true)
	for _, v := range []int{1, 2} {
		if err := a.custom.Upsert(a.ctx, tr.Slug, "adoptions", v, customDefs); err != nil {
			t.Fatalf("Upsert(%d): %v", v, err)
		}
	}
	got, err := a.custom.GetTrackerMetrics(a.ctx, tr.Slug)
	if err != nil {
		t.Fatalf("GetTrackerMetrics: %v", err)
	}
	if got["adoptions"] != 2 {
		t.Errorf("adoptions = %#v, want 2", got["adoptions"])
	}
	if n := a.rowCount("tracker_custom_metrics", "tracker_slug = ?", tr.Slug); n != 1 {
		t.Errorf("rows = %d, want 1", n)
	}
}

func TestCustomMetricUpsertRejects(t *testing.T) {
	tests := []struct {
		name    string
		key     string
		in      any
		defs    map[string]domain.CustomMetricDef
		wantErr error // nil means any error
	}{
		{"string for int", "adoptions", "7", customDefs, domain.ErrNonMatchingMetric},
		{"pointer for int", "adoptions", new(7), customDefs, domain.ErrNonMatchingMetric},
		{"int for float", "karma", 12, customDefs, domain.ErrNonMatchingMetric},
		{"string for bytes", "bonusUpload", "2 GiB", customDefs, domain.ErrNonMatchingMetric},
		{"key not in definition", "unknown", 1, customDefs, domain.ErrMetricNotSupported},
		{"definition has no custom metrics", "adoptions", 1, nil, nil},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			a := newTestApp(t)
			tr := a.seedTracker("t", true)
			err := a.custom.Upsert(a.ctx, tr.Slug, tt.key, tt.in, tt.defs)
			if err == nil {
				t.Fatalf("Upsert(%#v) succeeded, want error", tt.in)
			}
			if tt.wantErr != nil && !errors.Is(err, tt.wantErr) {
				t.Errorf("err = %v, want %v", err, tt.wantErr)
			}
			if n := a.rowCount("tracker_custom_metrics", ""); n != 0 {
				t.Errorf("rows = %d, want 0", n)
			}
		})
	}
}
