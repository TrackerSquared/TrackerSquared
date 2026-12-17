package tracker

import (
	"errors"
	"io"
	"maps"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync/atomic"
	"testing"

	"github.com/TrackerSquared/TrackerSquared/internal/domain"
)

func previewClient(srvURL string, steps ...domain.StepsDef) *Client {
	def := &domain.Definition{Slug: "alpha", Name: "Alpha", Steps: steps}
	return NewClient(http.DefaultClient, srvURL, def, &domain.Credentials{APIKey: "k"})
}

// An earlier step's exports fill in a later step's request, and every step's raw
// response is kept.
func TestFetchStepsPassesExportsOn(t *testing.T) {
	var gotID string
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		switch r.URL.Path {
		case "/api/user":
			io.WriteString(w, `{"response":{"id":42}}`)
		case "/api/stats":
			gotID = r.URL.Query().Get("id")
			io.WriteString(w, `{"uploaded":1}`)
		default:
			http.NotFound(w, r)
		}
	}))
	defer srv.Close()

	got := previewClient(srv.URL,
		domain.StepsDef{Name: "user", Request: domain.RequestDef{Path: "/api/user"}, Exports: map[string]string{"userId": "response.id"}},
		domain.StepsDef{Name: "stats", Request: domain.RequestDef{Path: "/api/stats", QueryParams: map[string]string{"id": "{{ .Vars.userId }}"}}},
	).FetchSteps(t.Context())

	if len(got) != 2 {
		t.Fatalf("got %d steps, want 2: %+v", len(got), got)
	}
	for i, want := range []struct{ name, body string }{{"user", `{"response":{"id":42}}`}, {"stats", `{"uploaded":1}`}} {
		s := got[i]
		if s.Err != nil || s.Name != want.name || s.Status != http.StatusOK || s.ContentType != "application/json" || string(s.Body) != want.body {
			t.Errorf("step %d = {name %q, status %d, type %q, body %s, err %v}, want %s 200 application/json %s",
				i, s.Name, s.Status, s.ContentType, s.Body, s.Err, want.name, want.body)
		}
	}
	if !maps.Equal(got[0].Exports, map[string]string{"userId": "42"}) {
		t.Errorf("user exports = %v, want userId 42", got[0].Exports)
	}
	if gotID != "42" {
		t.Errorf("stats request id = %q, want 42", gotID)
	}
}

// A non-2xx answer is reported with its status and body, and the steps after it
// aren't run.
func TestFetchStepsStopsAtNon2xx(t *testing.T) {
	var requests atomic.Int32
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		requests.Add(1)
		w.WriteHeader(http.StatusNotFound)
		io.WriteString(w, `{"error":"no such page"}`)
	}))
	defer srv.Close()

	got := previewClient(srv.URL,
		domain.StepsDef{Name: "one", Request: domain.RequestDef{Path: "/missing"}},
		domain.StepsDef{Name: "two", Request: domain.RequestDef{Path: "/api/stats"}},
	).FetchSteps(t.Context())

	if len(got) != 1 {
		t.Fatalf("got %d steps, want 1: %+v", len(got), got)
	}
	if got[0].Status != http.StatusNotFound || string(got[0].Body) != `{"error":"no such page"}` || got[0].Err == nil {
		t.Errorf("step = {status %d, body %s, err %v}, want 404 with its body and an error", got[0].Status, got[0].Body, got[0].Err)
	}
	if n := requests.Load(); n != 1 {
		t.Errorf("requests = %d, want 1", n)
	}
}

// A body that isn't JSON is still returned as it came, with its content type.
func TestFetchStepsKeepsNonJSONBody(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "text/html; charset=utf-8")
		io.WriteString(w, `<html>log in</html>`)
	}))
	defer srv.Close()

	got := previewClient(srv.URL, domain.StepsDef{Name: "page", Request: domain.RequestDef{Path: "/"}}).FetchSteps(t.Context())

	if len(got) != 1 {
		t.Fatalf("got %d steps, want 1", len(got))
	}
	if got[0].Err != nil || got[0].Status != http.StatusOK || got[0].ContentType != "text/html; charset=utf-8" || string(got[0].Body) != `<html>log in</html>` {
		t.Errorf("step = {status %d, type %q, body %s, err %v}, want 200 text/html with the page", got[0].Status, got[0].ContentType, got[0].Body, got[0].Err)
	}
}

// A missing export stops the run: the later steps would be sent without it.
func TestFetchStepsStopsAtMissingExport(t *testing.T) {
	var requests atomic.Int32
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		requests.Add(1)
		io.WriteString(w, `{"response":{}}`)
	}))
	defer srv.Close()

	got := previewClient(srv.URL,
		domain.StepsDef{Name: "user", Request: domain.RequestDef{Path: "/api/user"}, Exports: map[string]string{"userId": "response.id"}},
		domain.StepsDef{Name: "stats", Request: domain.RequestDef{Path: "/api/stats"}},
	).FetchSteps(t.Context())

	if len(got) != 1 {
		t.Fatalf("got %d steps, want 1: %+v", len(got), got)
	}
	if !errors.Is(got[0].Err, domain.ErrMissingResponseField) || string(got[0].Body) != `{"response":{}}` {
		t.Errorf("step = {body %s, err %v}, want the body and ErrMissingResponseField", got[0].Body, got[0].Err)
	}
	if n := requests.Load(); n != 1 {
		t.Errorf("requests = %d, want 1", n)
	}
}

// A path that would move the request to another host is refused before anything is sent.
func TestFetchStepsRefusesOtherHost(t *testing.T) {
	var requests atomic.Int32
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		requests.Add(1)
	}))
	defer srv.Close()

	got := previewClient(srv.URL, domain.StepsDef{Name: "evil", Request: domain.RequestDef{Path: "@example.invalid/api"}}).FetchSteps(t.Context())

	if len(got) != 1 || got[0].Err == nil || !strings.Contains(got[0].Err.Error(), "host") || got[0].Status != 0 || got[0].Body != nil {
		t.Errorf("steps = %+v, want one step with a host mismatch error and no response", got)
	}
	if n := requests.Load(); n != 0 {
		t.Errorf("requests = %d, want 0", n)
	}
}

func TestFetchStepsUnreachable(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {}))
	srv.Close()

	got := previewClient(srv.URL, domain.StepsDef{Name: "user", Request: domain.RequestDef{Path: "/api/user"}}).FetchSteps(t.Context())

	if len(got) != 1 || !errors.Is(got[0].Err, domain.ErrUpstreamUnreachable) {
		t.Errorf("steps = %+v, want one step with ErrUpstreamUnreachable", got)
	}
}

func TestProcessStep(t *testing.T) {
	body := []byte(`{"user":{"up":1000,"up2":24,"down":"lots","seeding":null,"id":7}}`)
	step := domain.StepsDef{
		Name: "user",
		Response: domain.ResponseDef{
			Uploaded:    &domain.FieldExtractor{Path: domain.StringList{"user.up", "user.up2"}},
			Downloaded:  &domain.FieldExtractor{Path: domain.StringList{"user.down"}},
			Seeding:     &domain.FieldExtractor{Path: domain.StringList{"user.seeding"}},
			BonusPoints: &domain.FieldExtractor{Path: domain.StringList{"user.bonus"}},
		},
		Exports: map[string]string{"userId": "user.id"},
	}

	got := ProcessStep(body, step)

	if got.Err != nil {
		t.Fatalf("err = %v, want none", got.Err)
	}
	if got.Data == nil || got.Data.Upload == nil || int64(*got.Data.Upload) != 1024 {
		t.Errorf("upload = %v, want 1024 (both paths summed)", got.Data)
	}
	if !maps.Equal(got.Exports, map[string]string{"userId": "7"}) {
		t.Errorf("exports = %v, want userId 7", got.Exports)
	}
	wantKinds := map[string]error{
		"downloaded":  nil,
		"seeding":     domain.ErrNilResponseField,
		"bonusPoints": domain.ErrMissingResponseField,
	}
	if len(got.Warnings) != len(wantKinds) {
		t.Errorf("warnings = %v, want one each for downloaded, seeding and bonusPoints", got.Warnings)
	}
	for _, w := range got.Warnings {
		want, ok := wantKinds[w.Field]
		if !ok {
			t.Errorf("unexpected warning %v", w)
			continue
		}
		if w.Step != "user" || (want != nil && !errors.Is(w, want)) {
			t.Errorf("warning %v, want step user and %v", w, want)
		}
	}
}

// A field the definition can't read at all (here an unknown custom metric type) is
// an error for the step, not a warning.
func TestProcessStepHardError(t *testing.T) {
	step := domain.StepsDef{Name: "user", Response: domain.ResponseDef{
		CustomMetrics: []domain.CustomField{{Key: "odd", Type: domain.MetricType("text"), FieldExtractor: domain.FieldExtractor{Path: domain.StringList{"x"}}}},
	}}

	got := ProcessStep([]byte(`{"x":"y"}`), step)

	if !errors.Is(got.Err, domain.ErrMetricNotSupported) || got.Data != nil {
		t.Errorf("got {data %v, err %v}, want no data and ErrMetricNotSupported", got.Data, got.Err)
	}
}

// A missing export is an error for the step, but what was read is still returned.
func TestProcessStepMissingExport(t *testing.T) {
	step := domain.StepsDef{
		Name:     "user",
		Response: domain.ResponseDef{Uploaded: &domain.FieldExtractor{Path: domain.StringList{"up"}}},
		Exports:  map[string]string{"userId": "id"},
	}

	got := ProcessStep([]byte(`{"up":5}`), step)

	if !errors.Is(got.Err, domain.ErrMissingResponseField) {
		t.Errorf("err = %v, want ErrMissingResponseField", got.Err)
	}
	if got.Data == nil || got.Data.Upload == nil || int64(*got.Data.Upload) != 5 {
		t.Errorf("data = %+v, want upload 5", got.Data)
	}
}
