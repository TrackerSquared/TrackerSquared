package app

import (
	"encoding/json"
	"fmt"
	"net/http"
	"strings"
	"sync/atomic"
	"testing"

	"github.com/TrackerSquared/TrackerSquared/internal/domain"
)

const previewFetchURL = "/api/definitions/preview/fetch"

type previewFetchStep struct {
	Name        string            `json:"name"`
	Status      int               `json:"status"`
	ContentType string            `json:"content_type"`
	JSON        json.RawMessage   `json:"json"`
	Text        *string           `json:"text"`
	Exports     map[string]string `json:"exports"`
	Error       string            `json:"error"`
}

type previewFetchBody struct {
	Steps []previewFetchStep `json:"steps"`
}

// draftStep is a step that isn't in any saved definition: it asks for /api/draft.
func draftStep() domain.StepsDef {
	step := statsStep()
	step.Name = "draft"
	step.Request.Path = "/api/draft"
	return step
}

// previewSite is a fake tracker that records the paths asked for and answers each
// with handler (fakeStatsBody when nil).
func (e *testEnv) previewSite(slug string, handler http.HandlerFunc) (*fakeSite, *[]string) {
	e.t.Helper()
	if handler == nil {
		handler = respond(http.StatusOK, fakeStatsBody)
	}
	var paths []string
	site := e.newFakeSite(slug, func(w http.ResponseWriter, r *http.Request) {
		paths = append(paths, r.URL.Path)
		handler(w, r)
	})
	return site, &paths
}

// With a tracker slug, the draft steps run against that tracker's URL with its saved
// credentials, not the steps of the saved definition.
func TestPreviewFetchWithTrackerUsesDraftAndStoredCredentials(t *testing.T) {
	e := newTestEnv(t)
	site, paths := e.previewSite("prv", nil)
	e.seedCreds(domain.Credentials{TrackerSlug: site.tracker.Slug, APIKey: "stored-secret"})

	rec := e.do(http.MethodPost, previewFetchURL, map[string]any{
		"tracker_slug": site.tracker.Slug,
		"steps":        []domain.StepsDef{draftStep()},
	})
	assertStatus(t, rec, http.StatusOK)
	got := decodeJSON[previewFetchBody](t, rec)

	if len(*paths) != 1 || (*paths)[0] != "/api/draft" {
		t.Errorf("paths requested = %v, want [/api/draft]", *paths)
	}
	if key := site.lastAPIKey.Load(); key != "stored-secret" {
		t.Errorf("sent X-Api-Key %v, want the stored key", key)
	}
	if len(got.Steps) != 1 {
		t.Fatalf("steps = %+v, want 1", got.Steps)
	}
	s := got.Steps[0]
	if s.Name != "draft" || s.Status != http.StatusOK || s.ContentType != "application/json" || s.Error != "" || s.Text != nil {
		t.Errorf("step = %+v, want draft 200 application/json with no error", s)
	}
	if string(s.JSON) != fakeStatsBody {
		t.Errorf("json = %s, want %s", s.JSON, fakeStatsBody)
	}
	if strings.Contains(rec.Body.String(), "stored-secret") {
		t.Errorf("response leaked the stored key: %s", rec.Body.String())
	}
}

// With a base URL and credentials, those are used and nothing needs saving first.
func TestPreviewFetchWithInlineCredentials(t *testing.T) {
	e := newTestEnv(t)
	site, paths := e.previewSite("inl", nil)

	rec := e.do(http.MethodPost, previewFetchURL, map[string]any{
		"base_url":    site.srv.URL,
		"credentials": map[string]any{"api_key": "inline-secret"},
		"steps":       []domain.StepsDef{draftStep()},
	})
	assertStatus(t, rec, http.StatusOK)

	if len(*paths) != 1 || (*paths)[0] != "/api/draft" {
		t.Errorf("paths requested = %v, want [/api/draft]", *paths)
	}
	if key := site.lastAPIKey.Load(); key != "inline-secret" {
		t.Errorf("sent X-Api-Key %v, want the inline key", key)
	}
	if strings.Contains(rec.Body.String(), "inline-secret") {
		t.Errorf("response leaked the inline key: %s", rec.Body.String())
	}
	if n := e.rowCount("credentials", "1 = 1"); n != 0 {
		t.Errorf("credential rows = %d, want 0 (inline credentials are never saved)", n)
	}
}

func TestPreviewFetchBadRequests(t *testing.T) {
	e := newTestEnv(t)
	site, paths := e.previewSite("bad", nil)
	e.seedCreds(domain.Credentials{TrackerSlug: site.tracker.Slug, APIKey: "key"})
	steps := []domain.StepsDef{draftStep()}
	creds := map[string]any{"api_key": "key"}
	noSlash := draftStep()
	noSlash.Request.Path = "api/draft"

	for _, c := range []struct {
		name string
		body any
	}{
		{"neither tracker nor base url", map[string]any{"steps": steps}},
		{"tracker and base url", map[string]any{"tracker_slug": site.tracker.Slug, "base_url": site.srv.URL, "steps": steps}},
		{"tracker and credentials", map[string]any{"tracker_slug": site.tracker.Slug, "credentials": creds, "steps": steps}},
		{"base url without credentials", map[string]any{"base_url": site.srv.URL, "steps": steps}},
		{"credentials without base url", map[string]any{"credentials": creds, "steps": steps}},
		{"empty credentials", map[string]any{"base_url": site.srv.URL, "credentials": map[string]any{}, "steps": steps}},
		{"base url not http", map[string]any{"base_url": "ftp://example.test", "credentials": creds, "steps": steps}},
		{"base url without host", map[string]any{"base_url": "http://", "credentials": creds, "steps": steps}},
		{"no steps", map[string]any{"tracker_slug": site.tracker.Slug, "steps": []domain.StepsDef{}}},
		{"step path without a slash", map[string]any{"tracker_slug": site.tracker.Slug, "steps": []domain.StepsDef{noSlash}}},
		{"unknown field", map[string]any{"tracker_slug": site.tracker.Slug, "steps": steps, "extra": true}},
		{"malformed json", `{"tracker_slug":`},
	} {
		t.Run(c.name, func(t *testing.T) {
			assertStatus(t, e.do(http.MethodPost, previewFetchURL, c.body), http.StatusBadRequest)
		})
	}
	if len(*paths) != 0 {
		t.Errorf("paths requested = %v, want none", *paths)
	}
}

func TestPreviewFetchUnknownTracker(t *testing.T) {
	e := newTestEnv(t)
	rec := e.do(http.MethodPost, previewFetchURL, map[string]any{"tracker_slug": "nope", "steps": []domain.StepsDef{draftStep()}})
	assertStatus(t, rec, http.StatusNotFound)
}

func TestPreviewFetchTrackerWithoutCredentials(t *testing.T) {
	e := newTestEnv(t)
	site, paths := e.previewSite("ncr", nil)
	rec := e.do(http.MethodPost, previewFetchURL, map[string]any{"tracker_slug": site.tracker.Slug, "steps": []domain.StepsDef{draftStep()}})
	assertStatus(t, rec, http.StatusBadRequest)
	if len(*paths) != 0 {
		t.Errorf("paths requested = %v, want none", *paths)
	}
}

// One step's export fills in the next step's request, and each step reports what it exported.
func TestPreviewFetchPassesExportsBetweenSteps(t *testing.T) {
	e := newTestEnv(t)
	var gotID atomic.Value
	site, _ := e.previewSite("exp", func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == "/api/index" {
			respond(http.StatusOK, `{"response":{"id":469}}`)(w, r)
			return
		}
		gotID.Store(r.URL.Query().Get("id"))
		respond(http.StatusOK, fakeStatsBody)(w, r)
	})
	e.seedCreds(domain.Credentials{TrackerSlug: site.tracker.Slug, APIKey: "key"})
	index := domain.StepsDef{Name: "index", Request: domain.RequestDef{Path: "/api/index"}, Exports: map[string]string{"userId": "response.id"}}
	stats := draftStep()
	stats.Request.QueryParams = map[string]string{"id": "{{ .Vars.userId }}"}

	rec := e.do(http.MethodPost, previewFetchURL, map[string]any{"tracker_slug": site.tracker.Slug, "steps": []domain.StepsDef{index, stats}})
	assertStatus(t, rec, http.StatusOK)
	got := decodeJSON[previewFetchBody](t, rec)

	if len(got.Steps) != 2 {
		t.Fatalf("steps = %+v, want 2", got.Steps)
	}
	if got.Steps[0].Exports["userId"] != "469" {
		t.Errorf("index exports = %v, want userId 469", got.Steps[0].Exports)
	}
	if id := gotID.Load(); id != "469" {
		t.Errorf("stats request id = %v, want 469", id)
	}
}

// A non-2xx answer comes back with its status and body, and the run stops there.
func TestPreviewFetchReportsNon2xx(t *testing.T) {
	e := newTestEnv(t)
	site, paths := e.previewSite("err", respond(http.StatusInternalServerError, `{"message":"broken"}`))
	e.seedCreds(domain.Credentials{TrackerSlug: site.tracker.Slug, APIKey: "key"})
	second := draftStep()
	second.Name = "second"

	rec := e.do(http.MethodPost, previewFetchURL, map[string]any{"tracker_slug": site.tracker.Slug, "steps": []domain.StepsDef{draftStep(), second}})
	assertStatus(t, rec, http.StatusOK)
	got := decodeJSON[previewFetchBody](t, rec)

	if len(got.Steps) != 1 {
		t.Fatalf("steps = %+v, want only the first", got.Steps)
	}
	s := got.Steps[0]
	if s.Status != http.StatusInternalServerError || string(s.JSON) != `{"message":"broken"}` || s.Error == "" {
		t.Errorf("step = %+v, want 500 with its body and an error", s)
	}
	if len(*paths) != 1 {
		t.Errorf("paths requested = %v, want 1", *paths)
	}
}

// A body that isn't JSON comes back as text.
func TestPreviewFetchReturnsTextBody(t *testing.T) {
	e := newTestEnv(t)
	site, _ := e.previewSite("txt", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "text/html")
		fmt.Fprint(w, "<html>log in</html>")
	})
	e.seedCreds(domain.Credentials{TrackerSlug: site.tracker.Slug, APIKey: "key"})

	rec := e.do(http.MethodPost, previewFetchURL, map[string]any{"tracker_slug": site.tracker.Slug, "steps": []domain.StepsDef{draftStep()}})
	assertStatus(t, rec, http.StatusOK)
	got := decodeJSON[previewFetchBody](t, rec)

	if len(got.Steps) != 1 || got.Steps[0].Text == nil || *got.Steps[0].Text != "<html>log in</html>" || got.Steps[0].JSON != nil {
		t.Errorf("steps = %+v, want one with the page as text and no json", got.Steps)
	}
}

// Fetching shows raw tracker responses, so it needs its own scope: editing
// definitions isn't enough.
func TestPreviewFetchNeedsExecuteScope(t *testing.T) {
	e := newTestEnv(t)
	site, _ := e.previewSite("scp", nil)
	e.seedCreds(domain.Credentials{TrackerSlug: site.tracker.Slug, APIKey: "key"})
	body := map[string]any{"tracker_slug": site.tracker.Slug, "steps": []domain.StepsDef{draftStep()}}

	for _, c := range []struct {
		scope domain.KeyScope
		want  int
	}{
		{domain.DefinitionsExecuteScope, http.StatusOK},
		{domain.DefinitionsWriteScope, http.StatusForbidden},
		{domain.DefinitionsReadScope, http.StatusForbidden},
	} {
		t.Run(string(c.scope), func(t *testing.T) {
			_, key, err := e.auth.CreateKey(e.ctx, string(c.scope), []string{string(c.scope)})
			if err != nil {
				t.Fatalf("CreateKey: %v", err)
			}
			assertStatus(t, e.doWithKey(key, http.MethodPost, previewFetchURL, body), c.want)
		})
	}
}

const previewProcessURL = "/api/definitions/preview/process"

type previewProcessStep struct {
	Extracted map[string]any    `json:"extracted"`
	Exports   map[string]string `json:"exports"`
	Warnings  []struct {
		Step  string `json:"step"`
		Field string `json:"field"`
		Kind  string `json:"kind"`
	} `json:"warnings"`
	Error string `json:"error"`
}

type previewProcessBody struct {
	Steps []previewProcessStep `json:"steps"`
}

// Processing runs the real extractors on bodies the client already has: paths are
// summed, unreadable fields are warnings, exports are read, and the tracker is never asked.
func TestPreviewProcessExtracts(t *testing.T) {
	e := newTestEnv(t)
	site, paths := e.previewSite("pro", nil)
	step := statsStep()
	step.Response.Uploaded.Path = domain.StringList{"user.uploaded", "user.extra"}
	step.Response.Tokens = &domain.FieldExtractor{Path: domain.StringList{"user.tokens"}}
	step.Exports = map[string]string{"userId": "user.id"}
	body := `{"user":{"id":7,"uploaded":1000,"extra":24,"downloaded":"lots","seedbonus":12.5,"seeding":null}}`

	rec := e.do(http.MethodPost, previewProcessURL, map[string]any{
		"steps":  []domain.StepsDef{step},
		"bodies": []json.RawMessage{json.RawMessage(body)},
	})
	assertStatus(t, rec, http.StatusOK)
	got := decodeJSON[previewProcessBody](t, rec)

	if len(got.Steps) != 1 {
		t.Fatalf("steps = %+v, want 1", got.Steps)
	}
	s := got.Steps[0]
	if s.Error != "" {
		t.Errorf("error = %q, want none", s.Error)
	}
	wantExtracted := map[string]any{"uploaded": float64(1024), "bonus_points": 12.5}
	if fmt.Sprint(s.Extracted) != fmt.Sprint(wantExtracted) {
		t.Errorf("extracted = %v, want %v", s.Extracted, wantExtracted)
	}
	if s.Exports["userId"] != "7" {
		t.Errorf("exports = %v, want userId 7", s.Exports)
	}
	kinds := map[string]string{}
	for _, w := range s.Warnings {
		if w.Step != "stats" {
			t.Errorf("warning %+v, want step stats", w)
		}
		kinds[w.Field] = w.Kind
	}
	wantKinds := map[string]string{"downloaded": "invalid", "seeding": "null", "tokens": "missing"}
	if fmt.Sprint(kinds) != fmt.Sprint(wantKinds) {
		t.Errorf("warning kinds = %v, want %v", kinds, wantKinds)
	}
	if len(*paths) != 0 || site.requests.Load() != 0 {
		t.Errorf("tracker requests = %v, want none", *paths)
	}
}

// A step the definition can't read at all reports its own error; the other steps
// are still processed.
func TestPreviewProcessHardErrorIsPerStep(t *testing.T) {
	e := newTestEnv(t)
	odd := domain.StepsDef{Name: "odd", Response: domain.ResponseDef{
		CustomMetrics: []domain.CustomField{{Key: "odd", Type: domain.MetricType("text"), FieldExtractor: domain.FieldExtractor{Path: domain.StringList{"x"}}}},
	}}

	rec := e.do(http.MethodPost, previewProcessURL, map[string]any{
		"steps":  []domain.StepsDef{statsStep(), odd},
		"bodies": []json.RawMessage{json.RawMessage(fakeStatsBody), json.RawMessage(`{"x":"y"}`)},
	})
	assertStatus(t, rec, http.StatusOK)
	got := decodeJSON[previewProcessBody](t, rec)

	if len(got.Steps) != 2 {
		t.Fatalf("steps = %+v, want 2", got.Steps)
	}
	if got.Steps[0].Error != "" || got.Steps[0].Extracted["uploaded"] != float64(1000) {
		t.Errorf("first step = %+v, want uploaded 1000 and no error", got.Steps[0])
	}
	if got.Steps[1].Error == "" || got.Steps[1].Extracted != nil {
		t.Errorf("second step = %+v, want an error and nothing extracted", got.Steps[1])
	}
}

func TestPreviewProcessBadRequests(t *testing.T) {
	e := newTestEnv(t)
	steps := []domain.StepsDef{statsStep()}
	for _, c := range []struct {
		name string
		body any
	}{
		{"more steps than bodies", map[string]any{"steps": steps, "bodies": []json.RawMessage{}}},
		{"more bodies than steps", map[string]any{"steps": steps, "bodies": []json.RawMessage{json.RawMessage(`{}`), json.RawMessage(`{}`)}}},
		{"no steps", map[string]any{"steps": []domain.StepsDef{}, "bodies": []json.RawMessage{}}},
		{"unknown field", map[string]any{"steps": steps, "bodies": []json.RawMessage{json.RawMessage(`{}`)}, "extra": true}},
		{"malformed json", `{"steps":`},
	} {
		t.Run(c.name, func(t *testing.T) {
			assertStatus(t, e.do(http.MethodPost, previewProcessURL, c.body), http.StatusBadRequest)
		})
	}
}

func TestPreviewProcessNeedsReadScope(t *testing.T) {
	e := newTestEnv(t)
	body := map[string]any{"steps": []domain.StepsDef{statsStep()}, "bodies": []json.RawMessage{json.RawMessage(fakeStatsBody)}}
	for _, c := range []struct {
		scope domain.KeyScope
		want  int
	}{
		{domain.DefinitionsReadScope, http.StatusOK},
		{domain.TrackersReadScope, http.StatusForbidden},
	} {
		t.Run(string(c.scope), func(t *testing.T) {
			_, key, err := e.auth.CreateKey(e.ctx, string(c.scope), []string{string(c.scope)})
			if err != nil {
				t.Fatalf("CreateKey: %v", err)
			}
			assertStatus(t, e.doWithKey(key, http.MethodPost, previewProcessURL, body), c.want)
		})
	}
}
