package domain

import (
	"errors"
	"testing"
	"time"
)

func TestDataPointFilterValidate(t *testing.T) {
	now := time.Date(2026, 1, 1, 12, 0, 0, 0, time.UTC)
	valid := func() DataPointFilter {
		return DataPointFilter{Resolution: "raw", Order: "DESC"}
	}

	tests := []struct {
		name    string
		mutate  func(f *DataPointFilter)
		wantErr bool
	}{
		{"defaults valid", func(f *DataPointFilter) {}, false},
		{"from before to", func(f *DataPointFilter) { f.From, f.To = now.Add(-time.Hour), now }, false},
		{"from equals to", func(f *DataPointFilter) { f.From, f.To = now, now }, false},
		{"from after to", func(f *DataPointFilter) { f.From, f.To = now, now.Add(-time.Second) }, true},
		{"only from", func(f *DataPointFilter) { f.From = now }, false},
		{"only to", func(f *DataPointFilter) { f.To = now }, false},
		{"order ASC", func(f *DataPointFilter) { f.Order = "ASC" }, false},
		{"order lowercase", func(f *DataPointFilter) { f.Order = "asc" }, true},
		{"order empty", func(f *DataPointFilter) { f.Order = "" }, true},
		{"order injection", func(f *DataPointFilter) { f.Order = "DESC; DROP TABLE data_points" }, true},
		{"resolution 1d", func(f *DataPointFilter) { f.Resolution = "1d" }, false},
		{"resolution all", func(f *DataPointFilter) { f.Resolution = "all" }, false},
		{"resolution bad", func(f *DataPointFilter) { f.Resolution = "2h" }, true},
		{"resolution empty", func(f *DataPointFilter) { f.Resolution = "" }, true},
		{"source qui", func(f *DataPointFilter) { f.DataSource = QuiSource }, false},
		{"source userscript", func(f *DataPointFilter) { f.DataSource = UserscriptSource }, false},
		{"source aggregated", func(f *DataPointFilter) { f.DataSource = "aggregated" }, true},
		{"source bad", func(f *DataPointFilter) { f.DataSource = "API" }, true},
		{"contains valid fields", func(f *DataPointFilter) { f.ContainsField = []string{"upload", "average_seedtime"} }, false},
		{"missing valid fields", func(f *DataPointFilter) { f.MissingField = []string{"tokens"} }, false},
		{"contains bad field", func(f *DataPointFilter) { f.ContainsField = []string{"upload", "source"} }, true},
		{"missing bad field", func(f *DataPointFilter) { f.MissingField = []string{"x; DROP TABLE data_points"} }, true},
		{"limit only", func(f *DataPointFilter) { f.Limit = 10 }, false},
		{"limit and offset", func(f *DataPointFilter) { f.Limit, f.Offset = 10, 5 }, false},
		{"offset without limit", func(f *DataPointFilter) { f.Offset = 5 }, true},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			f := valid()
			tt.mutate(&f)
			err := f.Validate()
			if (err != nil) != tt.wantErr {
				t.Errorf("Validate() err = %v, wantErr %v", err, tt.wantErr)
			}
		})
	}
}

func TestDataPointFilterValidateOffsetIsBadRequest(t *testing.T) {
	f := DataPointFilter{Resolution: "raw", Order: "DESC", Offset: 5}
	if err := f.Validate(); !errors.Is(err, ErrBadRequest) {
		t.Errorf("Validate() = %v, want ErrBadRequest", err)
	}
}

func TestDataPKConversions(t *testing.T) {
	ts := time.Date(2026, 1, 1, 12, 0, 0, 0, time.FixedZone("UTC+5", 5*60*60))
	up := int64(10)
	dp := DataPoint{TrackerSlug: "t3", Timestamp: ts, DataSource: UserscriptSource, Upload: &up}

	pk := dp.PK()
	if pk != (DataPK{TrackerSlug: "t3", Timestamp: ts, DataSource: UserscriptSource}) {
		t.Errorf("PK() = %+v", pk)
	}

	dps := ToDataPoints([]DataPK{pk, {TrackerSlug: "t4", Timestamp: ts, DataSource: APISource}})
	if len(dps) != 2 {
		t.Fatalf("ToDataPoints len = %d, want 2", len(dps))
	}
	if dps[0].PK() != pk {
		t.Errorf("round trip = %+v, want %+v", dps[0].PK(), pk)
	}
	if dps[0].Upload != nil {
		t.Errorf("ToDataPoints should only set key fields, got upload=%v", *dps[0].Upload)
	}
	if dps[1].TrackerSlug != "t4" || dps[1].DataSource != APISource {
		t.Errorf("second point = %+v", dps[1].PK())
	}
	if got := ToDataPoints(nil); len(got) != 0 {
		t.Errorf("ToDataPoints(nil) len = %d", len(got))
	}
}

func TestDataPointBuffer(t *testing.T) {
	const GiB = int64(1) << 30
	cases := []struct {
		name  string
		dp    *DataPoint
		ratio float64
		want  *int64
	}{
		// LST's own example: 400 GiB up, 500 GiB down at 0.4 is 500 GiB.
		{"at the buffer ratio", &DataPoint{Upload: new(400 * GiB), Download: new(500 * GiB)}, 0.4, new(500 * GiB)},
		{"upload less download at 1.0", &DataPoint{Upload: new(int64(3000)), Download: new(int64(1000))}, 1, new(int64(2000))},
		// A 0.3 ratio on a 0.4 site.
		{"negative below the buffer ratio", &DataPoint{Upload: new(30 * GiB), Download: new(100 * GiB)}, 0.4, new(-25 * GiB)},
		{"no upload", &DataPoint{Download: new(int64(1000))}, 0.4, nil},
		{"no download", &DataPoint{Upload: new(int64(1000))}, 0.4, nil},
		{"nil point", nil, 0.4, nil},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			got := c.dp.Buffer(c.ratio)
			switch {
			case c.want == nil && got != nil:
				t.Errorf("Buffer(%v) = %d, want nil", c.ratio, *got)
			case c.want != nil && got == nil:
				t.Errorf("Buffer(%v) = nil, want %d", c.ratio, *c.want)
			case c.want != nil && *got != *c.want:
				t.Errorf("Buffer(%v) = %d, want %d", c.ratio, *got, *c.want)
			}
		})
	}
}
