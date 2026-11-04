package tracker

import (
	"github.com/TrackerSquared/TrackerSquared/internal/domain"
	"github.com/TrackerSquared/TrackerSquared/internal/platform/units"
	"reflect"
	"testing"
	"time"
)

func Test_readResponse(t *testing.T) {
	tests := []struct {
		name string // description of this test case
		// Named input parameters for target function.
		jsonBody []byte
		def      domain.StepsDef
		want     *domain.TrackerData
		wantErr  bool
	}{
		struct {
			name     string
			jsonBody []byte
			def      domain.StepsDef
			want     *domain.TrackerData
			wantErr  bool
		}{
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
					Uploaded: &domain.FieldExtractor{
						Path: []string{"uploaded"},
					},
					Downloaded: &domain.FieldExtractor{
						Path: []string{"downloaded"},
					},
					UserGroup: &domain.FieldExtractor{
						Path: []string{"group"},
					},
					Seeding: &domain.FieldExtractor{
						Path: []string{"seeding"},
					},
				},
			},
			want: &domain.TrackerData{
				Upload:      new(units.ByteSize(53687091200)),
				Download:    new(units.ByteSize(1073741824)),
				BonusPoints: nil,
				UserGroup:   new(string("bot")),
				Seeding:     new(int(0)),
			},
			wantErr: false,
		},
		struct {
			name     string
			jsonBody []byte
			def      domain.StepsDef
			want     *domain.TrackerData
			wantErr  bool
		}{
			name:     "lst response",
			jsonBody: []byte(`{"data":{"username":"","group":"User","uploaded":"2.5 TiB","downloaded":"1 TiB","ratio":"2.5","buffer":"1.5 TiB","seeding":100,"leeching":0,"seedbonus":"12345.67","hit_and_runs":0},"api_key":{"expires_at":"2030-01-01T00:00:00+00:00"}}`),
			def: domain.StepsDef{
				Response: domain.ResponseDef{
					Uploaded: &domain.FieldExtractor{
						Path: []string{"data.uploaded"},
					},
					Downloaded: &domain.FieldExtractor{
						Path: []string{"data.downloaded"},
					},
					UserGroup: &domain.FieldExtractor{
						Path: []string{"data.group"},
					},
					BonusPoints: &domain.FieldExtractor{
						Path: []string{"data.seedbonus"},
					},
					Seeding: &domain.FieldExtractor{
						Path: []string{"data.seeding"},
					},
				},
			},
			want: &domain.TrackerData{
				Upload:      new(units.ByteSize(2748779069440)),
				Download:    new(units.ByteSize(1099511627776)),
				BonusPoints: new(float64(12345.67)),
				UserGroup:   new(string("User")),
				Seeding:     new(int(100)),
			},
			wantErr: false,
		},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			got, gotErr := readResponse(tt.jsonBody, tt.def)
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
