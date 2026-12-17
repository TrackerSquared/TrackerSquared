package tracker

import (
	"errors"
	"github.com/TrackerSquared/TrackerSquared/internal/domain"
	"github.com/TrackerSquared/TrackerSquared/internal/platform/units"
	"reflect"
	"strings"
	"testing"
	"time"
)

func Test_readResponse(t *testing.T) {
	type testCase struct {
		name     string
		jsonBody []byte
		def      domain.StepsDef
		want     *domain.TrackerData
		// wantWarnings lists the fields expected to be reported as unreadable.
		wantWarnings []string
		wantErr      bool
	}
	tests := []testCase{
		{
			name: "seedpool definition and response",
			jsonBody: []byte(`{
			  "username": "seedpool",
			  "group": "bot",
			  "uploaded": "50 GiB",
			  "downloaded": "1 GiB",
			  "ratio": "50",
			  "buffer": "124 GiB",
			  "seeding": 0,
			  "leeching": 0,
			  "seedbonus": "0.00",
			  "hit_and_runs": 0
			}`),
			def: domain.StepsDef{
				Response: domain.ResponseDef{
					Uploaded:   &domain.FieldExtractor{Path: []string{"uploaded"}},
					Downloaded: &domain.FieldExtractor{Path: []string{"downloaded"}},
					UserGroup:  &domain.FieldExtractor{Path: []string{"group"}},
					Seeding:    &domain.FieldExtractor{Path: []string{"seeding"}},
				},
			},
			want: &domain.TrackerData{
				Upload:      new(units.ByteSize(53687091200)),
				Download:    new(units.ByteSize(1073741824)),
				BonusPoints: nil,
				UserGroup:   new(string("bot")),
				Seeding:     new(int(0)),
			},
		},
		{
			name:     "lst response",
			jsonBody: []byte(`{"data":{"username":"","group":"User","uploaded":"2.5 TiB","downloaded":"1 TiB","ratio":"2.5","buffer":"1.5 TiB","seeding":100,"leeching":0,"seedbonus":"12345.67","hit_and_runs":0},"api_key":{"expires_at":"2030-01-01T00:00:00+00:00"}}`),
			def: domain.StepsDef{
				Response: domain.ResponseDef{
					Uploaded:    &domain.FieldExtractor{Path: []string{"data.uploaded"}},
					Downloaded:  &domain.FieldExtractor{Path: []string{"data.downloaded"}},
					UserGroup:   &domain.FieldExtractor{Path: []string{"data.group"}},
					BonusPoints: &domain.FieldExtractor{Path: []string{"data.seedbonus"}},
					Seeding:     &domain.FieldExtractor{Path: []string{"data.seeding"}},
				},
			},
			want: &domain.TrackerData{
				Upload:      new(units.ByteSize(2748779069440)),
				Download:    new(units.ByteSize(1099511627776)),
				BonusPoints: new(float64(12345.67)),
				UserGroup:   new(string("User")),
				Seeding:     new(int(100)),
			},
		},
		{
			name:     "null fields are skipped and the rest is kept",
			jsonBody: []byte(`{"upload":{"account":10737418240},"yen":{"current":10},"tracker":{"seeding":0,"seed_size":null,"avg_seed_time":null},"class":"Aka-chan"}`),
			def: domain.StepsDef{
				Name: "index",
				Response: domain.ResponseDef{
					Uploaded:    &domain.FieldExtractor{Path: []string{"upload.account"}},
					BonusPoints: &domain.FieldExtractor{Path: []string{"yen.current"}},
					Seeding:     &domain.FieldExtractor{Path: []string{"tracker.seeding"}},
					Seedsize:    &domain.FieldExtractor{Path: []string{"tracker.seed_size"}},
					AvgSeedtime: &domain.FieldExtractor{Path: []string{"tracker.avg_seed_time"}},
					UserGroup:   &domain.FieldExtractor{Path: []string{"class"}},
				},
			},
			want: &domain.TrackerData{
				Upload:      new(units.ByteSize(10737418240)),
				BonusPoints: new(float64(10)),
				Seeding:     new(int(0)),
				UserGroup:   new(string("Aka-chan")),
			},
			wantWarnings: []string{"seedsize", "averageSeedtime"},
		},
		{
			name:     "a summed field with one missing path is nil, not a partial sum",
			jsonBody: []byte(`{"a":100,"seeding":1}`),
			def: domain.StepsDef{
				Response: domain.ResponseDef{
					Uploaded: &domain.FieldExtractor{Path: []string{"a", "b"}},
					Seeding:  &domain.FieldExtractor{Path: []string{"seeding"}},
				},
			},
			want:         &domain.TrackerData{Seeding: new(int(1))},
			wantWarnings: []string{"uploaded"},
		},
		{
			name:     "too many paths on a single-path field is a definition error",
			jsonBody: []byte(`{"a":"x","b":"y"}`),
			def: domain.StepsDef{
				Response: domain.ResponseDef{
					UserGroup: &domain.FieldExtractor{Path: []string{"a", "b"}},
				},
			},
			wantErr: true,
		},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			got, warnings, gotErr := readResponse(tt.jsonBody, tt.def)
			if gotErr != nil {
				if !tt.wantErr {
					t.Errorf("readResponse() failed: %v", gotErr)
				}
				return
			}
			if tt.wantErr {
				t.Fatal("readResponse() succeeded unexpectedly")
			}
			got.PolledAt = time.Time{}
			if !reflect.DeepEqual(got, tt.want) {
				t.Errorf("\nGOT: %v\nWANT: %v", got, tt.want)
			}
			var gotFields []string
			for _, w := range warnings {
				if w.Step != tt.def.Name {
					t.Errorf("warning step = %q, want %q", w.Step, tt.def.Name)
				}
				gotFields = append(gotFields, w.Field)
			}
			if !reflect.DeepEqual(gotFields, tt.wantWarnings) {
				t.Errorf("warnings = %v, want %v", gotFields, tt.wantWarnings)
			}
		})
	}
}

func Test_readExports(t *testing.T) {
	tests := []struct {
		name string // description of this test case
		// Named input parameters for target function.
		jsonBody []byte
		def      domain.StepsDef
		want     map[string]string
		wantErr  bool
	}{
		struct {
			name     string
			jsonBody []byte
			def      domain.StepsDef
			want     map[string]string
			wantErr  bool
		}{
			name: "ops test",
			jsonBody: []byte(`
				{
					"status": "success",
					"response": {
						"username": "dr4g0n",
						"id": 469,
						"authkey": "redacted",
						"passkey": "redacted",
						"notifications": {
							"messages": 0,
							"notifications": 9000,
							"newAnnouncement": false,
							"newBlog": false
						},
						"userstats": {
							"uploaded": 585564424629,
							"downloaded": 177461229738,
							"ratio": 3.29,
							"requiredratio": 0.6,
							"bonusPoints": 220903,
							"bonusPointsPerHour": 1.28,
							"class": "VIP"
						}
					}
				}
			`),
			def: domain.StepsDef{
				Exports: map[string]string{"id": "response.id", "username": "response.username"},
			},
			want: map[string]string{"id": "469", "username": "dr4g0n"},
		},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			got, gotErr := readExports(tt.jsonBody, tt.def)
			if gotErr != nil {
				if !tt.wantErr {
					t.Errorf("readExports() failed: %v", gotErr)
				}
				return
			}
			if tt.wantErr {
				t.Fatal("readExports() succeeded unexpectedly")
			}
			if !reflect.DeepEqual(got, tt.want) {
				t.Errorf("readExports() = %v, want %v", got, tt.want)
			}
		})
	}
}

// A missing export says which export and path it was, and is still a missing field.
func Test_readExportsNamesMissingExport(t *testing.T) {
	def := domain.StepsDef{Exports: map[string]string{"userID": "response.id"}}
	_, err := readExports([]byte(`{"response":{}}`), def)
	if !errors.Is(err, domain.ErrMissingResponseField) {
		t.Fatalf("err = %v, want ErrMissingResponseField", err)
	}
	if msg := err.Error(); !strings.Contains(msg, "userID") || !strings.Contains(msg, "response.id") {
		t.Errorf("err = %q, want it to name the export userID and path response.id", msg)
	}
}

// Custom metrics leave the tracker client as plain values (int, float64, units.ByteSize),
// the same types the custom metric service stores. A pointer here fails every sync.
func Test_readResponseCustomMetricValues(t *testing.T) {
	jsonBody := []byte(`{"adoptions": 7, "karma": "12.5", "bonusUpload": "2 GiB", "a": 3, "b": "4"}`)
	def := domain.StepsDef{
		Name: "stats",
		Response: domain.ResponseDef{
			CustomMetrics: []domain.CustomField{
				{Key: "adoptions", Type: domain.IntMT, FieldExtractor: domain.FieldExtractor{Path: []string{"adoptions"}}},
				{Key: "karma", Type: domain.FloatMT, FieldExtractor: domain.FieldExtractor{Path: []string{"karma"}}},
				{Key: "bonusUpload", Type: domain.ByteMT, FieldExtractor: domain.FieldExtractor{Path: []string{"bonusUpload"}}},
				{Key: "summed", Type: domain.IntMT, FieldExtractor: domain.FieldExtractor{Path: []string{"a", "b"}}},
			},
		},
	}

	got, warnings, err := readResponse(jsonBody, def)
	if err != nil {
		t.Fatalf("readResponse() failed: %v", err)
	}
	if len(warnings) != 0 {
		t.Errorf("warnings = %v, want none", warnings)
	}
	want := map[string]any{
		"adoptions":   7,
		"karma":       12.5,
		"bonusUpload": units.ByteSize(2 << 30),
		"summed":      7,
	}
	if !reflect.DeepEqual(got.CustomMetrics, want) {
		t.Errorf("custom metrics:\nGOT:  %#v\nWANT: %#v", got.CustomMetrics, want)
	}
}

// An unreadable custom metric is a warning and is left out, not stored as nil.
func Test_readResponseUnreadableCustomMetric(t *testing.T) {
	jsonBody := []byte(`{"seeding": 1, "adoptions": null}`)
	def := domain.StepsDef{
		Name: "stats",
		Response: domain.ResponseDef{
			Seeding: &domain.FieldExtractor{Path: []string{"seeding"}},
			CustomMetrics: []domain.CustomField{
				{Key: "adoptions", Type: domain.IntMT, FieldExtractor: domain.FieldExtractor{Path: []string{"adoptions"}}},
				{Key: "missing", Type: domain.FloatMT, FieldExtractor: domain.FieldExtractor{Path: []string{"nope"}}},
			},
		},
	}

	got, warnings, err := readResponse(jsonBody, def)
	if err != nil {
		t.Fatalf("readResponse() failed: %v", err)
	}
	if len(got.CustomMetrics) != 0 {
		t.Errorf("custom metrics = %#v, want none", got.CustomMetrics)
	}
	var fields []string
	for _, w := range warnings {
		fields = append(fields, w.Field)
	}
	if want := []string{"custom.adoptions", "custom.missing"}; !reflect.DeepEqual(fields, want) {
		t.Errorf("warnings = %v, want %v", fields, want)
	}
}
