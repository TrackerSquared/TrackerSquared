package tracker

import (
	"errors"
	"io"
	"net/http"
	"net/http/httptest"
	"reflect"
	"strconv"
	"strings"
	"testing"
	"time"

	"github.com/TrackerSquared/TrackerSquared/internal/domain"
)

func eventPath(p ...string) *domain.FieldExtractor {
	return &domain.FieldExtractor{Path: p}
}

func eventEndsAt(path, format, location string) *domain.TimeExtractor {
	return &domain.TimeExtractor{FieldExtractor: domain.FieldExtractor{Path: []string{path}}, Format: format, Location: location}
}

func activeUntil(s string) domain.TrackerEventObservation {
	t, err := time.Parse(time.RFC3339, s)
	if err != nil {
		panic(err)
	}
	return domain.TrackerEventObservation{State: domain.ActiveObserved, EndsAt: &t}
}

var noneObserved = domain.TrackerEventObservation{State: domain.NoneObserved}

// How one kind of tracker event is read from a response. Without a flag, the end time
// decides: a future end is active, a null, zero or past one is none. With a flag, false
// is none whatever the end time says, and true needs a readable future end, unless the
// definition reads no end time at all: then it is active without one. Anything
// that can't be read is an error naming the part that failed, so the sync reports it
// and leaves the kind out ("not checked") rather than guessing.
func Test_extractTrackerEvent(t *testing.T) {
	polledAt := time.Date(2026, 12, 10, 12, 0, 0, 500_000_000, time.UTC)
	plain := domain.TrackerEventExtractor{EndsAt: eventEndsAt("until", "", "")}
	flagged := domain.TrackerEventExtractor{Active: eventPath("on"), EndsAt: eventEndsAt("until", "", "")}
	flagOnly := domain.TrackerEventExtractor{Active: eventPath("on")}
	aither := domain.TrackerEventExtractor{
		Active: eventPath("is_global_free_leech"),
		EndsAt: eventEndsAt("global_free_leech_until", "1/2/2006 3:04 PM MST", "America/New_York"),
	}

	tests := []struct {
		name      string
		extractor domain.TrackerEventExtractor
		body      string
		want      domain.TrackerEventObservation
		// wantErrPart is the part named in the error, "active" or "endsAt"; empty means no error.
		wantErrPart string
		// wantErrIs, when set, is an error the failure must wrap.
		wantErrIs error
	}{
		{name: "future RFC3339 end", extractor: plain, body: `{"until": "2026-12-12T18:00:00Z"}`, want: activeUntil("2026-12-12T18:00:00Z")},
		{name: "future end with an offset is stored as the same instant", extractor: plain, body: `{"until": "2026-12-12T19:00:00+01:00"}`, want: activeUntil("2026-12-12T18:00:00Z")},
		{name: "fraction of a second is dropped", extractor: plain, body: `{"until": "2026-12-12T18:00:00.999Z"}`, want: activeUntil("2026-12-12T18:00:00Z")},
		{name: "future end in unix seconds", extractor: plain, body: `{"until": 1797098400}`, want: activeUntil("2026-12-12T18:00:00Z")},
		{name: "future end in unix milliseconds", extractor: plain, body: `{"until": 1797098400999}`, want: activeUntil("2026-12-12T18:00:00Z")},
		{name: "future end as date and time", extractor: plain, body: `{"until": "2026-12-12 18:00:00"}`, want: activeUntil("2026-12-12T18:00:00Z")},
		{name: "null end is none", extractor: plain, body: `{"until": null}`, want: noneObserved},
		{name: "zero end is none", extractor: plain, body: `{"until": 0}`, want: noneObserved},
		{name: "past end is none", extractor: plain, body: `{"until": "2017-12-23T20:00:00Z"}`, want: noneObserved},
		{name: "end in the same second as the poll is none", extractor: plain, body: `{"until": "2026-12-10T12:00:00.9Z"}`, want: noneObserved},
		{name: "end in the next second is active", extractor: plain, body: `{"until": "2026-12-10T12:00:01Z"}`, want: activeUntil("2026-12-10T12:00:01Z")},
		{name: "missing end", extractor: plain, body: `{}`, wantErrPart: "endsAt", wantErrIs: domain.ErrMissingResponseField},
		{name: "empty end", extractor: plain, body: `{"until": ""}`, wantErrPart: "endsAt"},
		{name: "unreadable end", extractor: plain, body: `{"until": "soon"}`, wantErrPart: "endsAt"},

		{name: "flag false is none", extractor: flagged, body: `{"on": false, "until": "2026-12-12T18:00:00Z"}`, want: noneObserved},
		{name: "flag false doesn't read a past end", extractor: flagged, body: `{"on": false, "until": "2017-12-23T20:00:00Z"}`, want: noneObserved},
		{name: "flag false doesn't read a missing end", extractor: flagged, body: `{"on": false}`, want: noneObserved},
		{name: "flag false doesn't read an unreadable end", extractor: flagged, body: `{"on": false, "until": "soon"}`, want: noneObserved},
		{name: "flag true with a future end", extractor: flagged, body: `{"on": true, "until": "2026-12-12T18:00:00Z"}`, want: activeUntil("2026-12-12T18:00:00Z")},
		{name: "flag true with a past end", extractor: flagged, body: `{"on": true, "until": "2017-12-23T20:00:00Z"}`, wantErrPart: "endsAt"},
		{name: "flag true with an end in the poll's second", extractor: flagged, body: `{"on": true, "until": "2026-12-10T12:00:00Z"}`, wantErrPart: "endsAt"},
		{name: "flag true with a null end", extractor: flagged, body: `{"on": true, "until": null}`, wantErrPart: "endsAt"},
		{name: "flag true with a zero end", extractor: flagged, body: `{"on": true, "until": 0}`, wantErrPart: "endsAt"},
		{name: "flag true with a missing end", extractor: flagged, body: `{"on": true}`, wantErrPart: "endsAt", wantErrIs: domain.ErrMissingResponseField},
		{name: "missing flag", extractor: flagged, body: `{"until": "2026-12-12T18:00:00Z"}`, wantErrPart: "active", wantErrIs: domain.ErrMissingResponseField},
		{name: "null flag", extractor: flagged, body: `{"on": null, "until": "2026-12-12T18:00:00Z"}`, wantErrPart: "active", wantErrIs: domain.ErrNilResponseField},
		{name: "flag as a string", extractor: flagged, body: `{"on": "true", "until": "2026-12-12T18:00:00Z"}`, wantErrPart: "active"},
		{name: "flag as a number", extractor: flagged, body: `{"on": 1, "until": "2026-12-12T18:00:00Z"}`, wantErrPart: "active"},

		{name: "flag only, true, is active without an end", extractor: flagOnly, body: `{"on": true}`, want: domain.TrackerEventObservation{State: domain.ActiveObserved}},
		{name: "flag only, false, is none", extractor: flagOnly, body: `{"on": false}`, want: noneObserved},
		{name: "flag only, missing", extractor: flagOnly, body: `{}`, wantErrPart: "active", wantErrIs: domain.ErrMissingResponseField},
		{name: "neither flag nor end time", extractor: domain.TrackerEventExtractor{}, body: `{"on": true}`, wantErrPart: "endsAt", wantErrIs: domain.ErrBadDefinition},

		{name: "aither response with freeleech off", extractor: aither, body: `{"is_global_free_leech": false, "global_free_leech_until": "12/23/2017 3:00 PM EST"}`, want: noneObserved},
		{name: "aither EST in winter is UTC-5", extractor: aither, body: `{"is_global_free_leech": true, "global_free_leech_until": "12/23/2026 3:00 PM EST"}`, want: activeUntil("2026-12-23T20:00:00Z")},
		{name: "aither EDT in summer is UTC-4", extractor: aither, body: `{"is_global_free_leech": true, "global_free_leech_until": "7/1/2027 3:00 PM EDT"}`, want: activeUntil("2027-07-01T19:00:00Z")},
		{name: "aither EST written in summer is still UTC-5", extractor: aither, body: `{"is_global_free_leech": true, "global_free_leech_until": "7/1/2027 3:00 PM EST"}`, want: activeUntil("2027-07-01T20:00:00Z")},
		{name: "aither month and day without padding", extractor: aither, body: `{"is_global_free_leech": true, "global_free_leech_until": "1/5/2027 11:30 AM EST"}`, want: activeUntil("2027-01-05T16:30:00Z")},
		{name: "aither month and day with padding", extractor: aither, body: `{"is_global_free_leech": true, "global_free_leech_until": "01/05/2027 11:30 AM EST"}`, want: activeUntil("2027-01-05T16:30:00Z")},
		{name: "aither end that doesn't match the format", extractor: aither, body: `{"is_global_free_leech": true, "global_free_leech_until": "2027-01-05T16:30:00Z"}`, wantErrPart: "endsAt"},

		{
			name:      "location without a format reads a time without an offset in that zone",
			extractor: domain.TrackerEventExtractor{EndsAt: eventEndsAt("until", "", "Europe/Paris")},
			body:      `{"until": "2026-12-12 19:00:00"}`,
			want:      activeUntil("2026-12-12T18:00:00Z"),
		},
		{
			name:      "location doesn't move a time with an offset",
			extractor: domain.TrackerEventExtractor{EndsAt: eventEndsAt("until", "", "Europe/Paris")},
			body:      `{"until": "2026-12-12T18:00:00Z"}`,
			want:      activeUntil("2026-12-12T18:00:00Z"),
		},
		{
			name:      "location doesn't move a unix time",
			extractor: domain.TrackerEventExtractor{EndsAt: eventEndsAt("until", "", "Europe/Paris")},
			body:      `{"until": 1797098400}`,
			want:      activeUntil("2026-12-12T18:00:00Z"),
		},
		{
			name:      "a format without a zone and no location is UTC",
			extractor: domain.TrackerEventExtractor{EndsAt: eventEndsAt("until", "02.01.2006 15:04", "")},
			body:      `{"until": "12.12.2026 18:00"}`,
			want:      activeUntil("2026-12-12T18:00:00Z"),
		},
		{
			name:        "a format replaces the default formats",
			extractor:   domain.TrackerEventExtractor{EndsAt: eventEndsAt("until", "02.01.2006 15:04", "")},
			body:        `{"until": "2026-12-12T18:00:00Z"}`,
			wantErrPart: "endsAt",
		},
		{
			name:        "unknown location",
			extractor:   domain.TrackerEventExtractor{EndsAt: eventEndsAt("until", "", "Mars/Olympus_Mons")},
			body:        `{"until": "2026-12-12 18:00:00"}`,
			wantErrPart: "endsAt",
		},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			got, err := extractTrackerEvent([]byte(tt.body), tt.extractor, polledAt)
			if tt.wantErrPart != "" {
				if err == nil {
					t.Fatalf("extractTrackerEvent() = %+v, want an error", got)
				}
				if !strings.HasPrefix(err.Error(), tt.wantErrPart+":") {
					t.Errorf("error = %q, want it to name %s", err, tt.wantErrPart)
				}
				if tt.wantErrIs != nil && !errors.Is(err, tt.wantErrIs) {
					t.Errorf("error = %v, want it to wrap %v", err, tt.wantErrIs)
				}
				return
			}
			if err != nil {
				t.Fatalf("extractTrackerEvent() failed: %v", err)
			}
			if got.State != tt.want.State {
				t.Fatalf("state = %q, want %q", got.State, tt.want.State)
			}
			switch {
			case tt.want.EndsAt == nil && got.EndsAt != nil:
				t.Errorf("ends_at = %v, want none", got.EndsAt)
			case tt.want.EndsAt != nil && got.EndsAt == nil:
				t.Errorf("ends_at = nil, want %v", tt.want.EndsAt)
			case tt.want.EndsAt != nil && !got.EndsAt.Equal(*tt.want.EndsAt):
				t.Errorf("ends_at = %v, want %v", got.EndsAt.UTC(), tt.want.EndsAt.UTC())
			}
			if got.EndsAt != nil {
				if err := got.Validate(); err != nil {
					t.Errorf("observation would be refused by ingestion: %v", err)
				}
			}
		})
	}
}

// A flag must be a real JSON boolean. Strings and numbers are refused rather than
// guessed at, and a missing or null flag is reported like any other field.
func Test_extractBool(t *testing.T) {
	tests := []struct {
		name      string
		extractor *domain.FieldExtractor
		body      string
		want      *bool
		wantErrIs error
		wantErr   bool
	}{
		{name: "not configured", extractor: nil, body: `{}`},
		{name: "true", extractor: eventPath("on"), body: `{"on": true}`, want: new(true)},
		{name: "false", extractor: eventPath("on"), body: `{"on": false}`, want: new(false)},
		{name: "nested path", extractor: eventPath("site.freeleech"), body: `{"site": {"freeleech": true}}`, want: new(true)},
		{name: "missing", extractor: eventPath("on"), body: `{}`, wantErr: true, wantErrIs: domain.ErrMissingResponseField},
		{name: "null", extractor: eventPath("on"), body: `{"on": null}`, wantErr: true, wantErrIs: domain.ErrNilResponseField},
		{name: "string true", extractor: eventPath("on"), body: `{"on": "true"}`, wantErr: true},
		{name: "number one", extractor: eventPath("on"), body: `{"on": 1}`, wantErr: true},
		{name: "number zero", extractor: eventPath("on"), body: `{"on": 0}`, wantErr: true},
		{name: "object", extractor: eventPath("on"), body: `{"on": {}}`, wantErr: true},
		{name: "two paths", extractor: eventPath("a", "b"), body: `{"a": true, "b": true}`, wantErr: true, wantErrIs: domain.ErrTooManyPaths},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			got, err := extractBool([]byte(tt.body), tt.extractor)
			if tt.wantErr {
				if err == nil {
					t.Fatalf("extractBool() = %v, want an error", got)
				}
				if tt.wantErrIs != nil && !errors.Is(err, tt.wantErrIs) {
					t.Errorf("error = %v, want it to wrap %v", err, tt.wantErrIs)
				}
				return
			}
			if err != nil {
				t.Fatalf("extractBool() failed: %v", err)
			}
			if !reflect.DeepEqual(got, tt.want) {
				t.Errorf("extractBool() = %v, want %v", got, tt.want)
			}
		})
	}
}

// Through a whole step: each kind is read on its own, a kind that can't be read is a
// warning and left out (not "none"), and it doesn't stop the rest of the step.
func Test_readResponseTrackerEvents(t *testing.T) {
	def := domain.StepsDef{
		Name: "stats",
		Response: domain.ResponseDef{
			Seeding: &domain.FieldExtractor{Path: []string{"seeding"}},
			TrackerEvents: map[domain.TrackerEventKind]domain.TrackerEventExtractor{
				domain.FreeleechEvent:         {EndsAt: eventEndsAt("site_until", "", "")},
				domain.PersonalFreeleechEvent: {Active: eventPath("personal_on"), EndsAt: eventEndsAt("personal_until", "", "")},
			},
		},
	}

	t.Run("both kinds read", func(t *testing.T) {
		got, warnings, err := readResponse([]byte(`{"seeding": 3, "site_until": "2099-01-01T00:00:00Z", "personal_on": false}`), def)
		if err != nil {
			t.Fatalf("readResponse() failed: %v", err)
		}
		if len(warnings) != 0 {
			t.Errorf("warnings = %v, want none", warnings)
		}
		want := map[domain.TrackerEventKind]domain.TrackerEventObservation{
			domain.FreeleechEvent:         activeUntil("2099-01-01T00:00:00Z"),
			domain.PersonalFreeleechEvent: noneObserved,
		}
		if !reflect.DeepEqual(got.TrackerEvents, want) {
			t.Errorf("tracker events:\nGOT:  %#v\nWANT: %#v", got.TrackerEvents, want)
		}
		if err := got.ValidateTrackerEvents(); err != nil {
			t.Errorf("payload would be refused by ingestion: %v", err)
		}
	})

	t.Run("an unreadable kind is a warning and left out", func(t *testing.T) {
		got, warnings, err := readResponse([]byte(`{"seeding": 3, "site_until": "2099-01-01T00:00:00Z", "personal_on": "yes"}`), def)
		if err != nil {
			t.Fatalf("readResponse() failed: %v", err)
		}
		if _, ok := got.TrackerEvents[domain.PersonalFreeleechEvent]; ok {
			t.Errorf("personal freeleech = %+v, want it left out", got.TrackerEvents[domain.PersonalFreeleechEvent])
		}
		if _, ok := got.TrackerEvents[domain.FreeleechEvent]; !ok {
			t.Errorf("site freeleech left out, want it read")
		}
		if got.Seeding == nil || *got.Seeding != 3 {
			t.Errorf("seeding = %v, want 3", got.Seeding)
		}
		var fields []string
		for _, w := range warnings {
			fields = append(fields, w.Field)
		}
		if want := []string{"trackerEvents.personal_freeleech"}; !reflect.DeepEqual(fields, want) {
			t.Errorf("warnings = %v, want %v", fields, want)
		}
	})

	t.Run("a response without the fields leaves every kind out", func(t *testing.T) {
		got, warnings, err := readResponse([]byte(`{"seeding": 3}`), def)
		if err != nil {
			t.Fatalf("readResponse() failed: %v", err)
		}
		if len(got.TrackerEvents) != 0 {
			t.Errorf("tracker events = %#v, want none", got.TrackerEvents)
		}
		if len(warnings) != 2 {
			t.Errorf("warnings = %v, want one per kind", warnings)
		}
	})

	t.Run("a step that reads no events sends none", func(t *testing.T) {
		got, _, err := readResponse([]byte(`{"seeding": 3}`), domain.StepsDef{Name: "stats", Response: domain.ResponseDef{Seeding: def.Response.Seeding}})
		if err != nil {
			t.Fatalf("readResponse() failed: %v", err)
		}
		if len(got.TrackerEvents) != 0 {
			t.Errorf("tracker events = %#v, want none", got.TrackerEvents)
		}
	})

	t.Run("a flag with two paths fails the step", func(t *testing.T) {
		bad := domain.StepsDef{Name: "stats", Response: domain.ResponseDef{
			TrackerEvents: map[domain.TrackerEventKind]domain.TrackerEventExtractor{
				domain.FreeleechEvent: {Active: eventPath("a", "b"), EndsAt: eventEndsAt("until", "", "")},
			},
		}}
		if _, _, err := readResponse([]byte(`{"a": true, "b": true, "until": "2099-01-01T00:00:00Z"}`), bad); !errors.Is(err, domain.ErrTooManyPaths) {
			t.Errorf("readResponse() error = %v, want ErrTooManyPaths", err)
		}
	})
}

// The shipped Aither and AnimeBytes definitions, run against responses shaped like
// the real ones. Aither reads freeleech from a second step; AnimeBytes from its one
// stats step, where 0 means no freeleech.
func TestShippedDefinitionsReadFreeleech(t *testing.T) {
	r, err := NewRegistry("../../../definitions", t.TempDir())
	if err != nil {
		t.Fatalf("NewRegistry: %v", err)
	}
	ny, err := time.LoadLocation("America/New_York")
	if err != nil {
		t.Fatalf("load location: %v", err)
	}
	end := time.Now().Add(72 * time.Hour).Truncate(time.Minute)

	fetch := func(t *testing.T, slug string, responses map[string]string) *domain.TrackerData {
		t.Helper()
		def, ok := r.Find(slug)
		if !ok {
			t.Fatalf("no %s definition", slug)
		}
		srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, req *http.Request) {
			body, ok := responses[req.URL.Path]
			if !ok {
				http.NotFound(w, req)
				return
			}
			io.WriteString(w, body)
		}))
		defer srv.Close()
		data, _, err := NewClient(srv.Client(), srv.URL, def, &domain.Credentials{APIKey: "k"}).FetchStats(t.Context())
		if err != nil {
			t.Fatalf("FetchStats: %v", err)
		}
		if err := data.ValidateTrackerEvents(); err != nil {
			t.Errorf("payload would be refused by ingestion: %v", err)
		}
		return data
	}

	aitherUser := `{"uploaded": "1 GiB", "downloaded": "1 GiB", "group": "Phobos"}`
	t.Run("aither off", func(t *testing.T) {
		data := fetch(t, "aither", map[string]string{
			"/api/user":                     aitherUser,
			"/api/events/global-free-leech": `{"is_global_free_leech": false, "global_free_leech_until": "12/23/2017 3:00 PM EST"}`,
		})
		if got := data.TrackerEvents[domain.FreeleechEvent]; !reflect.DeepEqual(got, noneObserved) {
			t.Errorf("freeleech = %+v, want none", got)
		}
	})
	t.Run("aither on", func(t *testing.T) {
		data := fetch(t, "aither", map[string]string{
			"/api/user":                     aitherUser,
			"/api/events/global-free-leech": `{"is_global_free_leech": true, "global_free_leech_until": "` + end.In(ny).Format("1/2/2006 3:04 PM MST") + `"}`,
		})
		got := data.TrackerEvents[domain.FreeleechEvent]
		if got.State != domain.ActiveObserved || got.EndsAt == nil || !got.EndsAt.Equal(end) {
			t.Errorf("freeleech = %+v ends %v, want active until %v", got, got.EndsAt, end.UTC())
		}
	})

	t.Run("animebytes off", func(t *testing.T) {
		data := fetch(t, "anime-bytes", map[string]string{"/api/stats/personal": `{"upload": {"account": 1}, "freeleech": 0}`})
		if got := data.TrackerEvents[domain.FreeleechEvent]; !reflect.DeepEqual(got, noneObserved) {
			t.Errorf("freeleech = %+v, want none", got)
		}
	})
	t.Run("animebytes on", func(t *testing.T) {
		data := fetch(t, "anime-bytes", map[string]string{"/api/stats/personal": `{"upload": {"account": 1}, "freeleech": ` + strconv.FormatInt(end.Unix(), 10) + `}`})
		got := data.TrackerEvents[domain.FreeleechEvent]
		if got.State != domain.ActiveObserved || got.EndsAt == nil || !got.EndsAt.Equal(end) {
			t.Errorf("freeleech = %+v ends %v, want active until %v", got, got.EndsAt, end.UTC())
		}
	})
}
