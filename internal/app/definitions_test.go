package app

import (
	"bytes"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"reflect"
	"strings"
	"testing"

	"github.com/TrackerSquared/TrackerSquared/internal/domain"
)

// doDefinition sends a JSON body with the Content-Type the definitions API requires.
func (e *testEnv) doDefinition(method, path string, body any) *httptest.ResponseRecorder {
	e.t.Helper()
	raw, err := json.Marshal(body)
	if err != nil {
		e.t.Fatalf("marshal body: %v", err)
	}
	req := httptest.NewRequest(method, path, bytes.NewReader(raw))
	req.Header.Set("Content-Type", "application/json")
	rec := httptest.NewRecorder()
	e.mux.ServeHTTP(rec, req)
	return rec
}

func definitionBody(slug, url string) map[string]any {
	body := map[string]any{"name": "Def " + slug, "default_urls": []string{url}}
	if slug != "" {
		body["slug"] = slug
	}
	return body
}

func TestGetDefinitionBySlug(t *testing.T) {
	e := newTestEnv(t)
	e.addDefinition(&domain.Definition{Slug: "my-tracker", Name: "My Tracker", DefaultURLs: []string{"https://my.example"}})

	for _, key := range []string{"my-tracker", "MY-TRACKER"} {
		rec := e.do(http.MethodGet, "/api/definitions/"+key, nil)
		assertStatus(t, rec, http.StatusOK)
		if got := decodeJSON[domain.Definition](t, rec); got.Name != "My Tracker" {
			t.Errorf("GET /api/definitions/%s = %+v, want My Tracker", key, got)
		}
	}
	assertStatus(t, e.do(http.MethodGet, "/api/definitions/nope", nil), http.StatusNotFound)
}

// The slug is stored as given: it becomes the file name and the URL handle, so it isn't
// rewritten (e.g. upper-cased) behind the client's back.
func TestCreateDefinitionKeepsSlug(t *testing.T) {
	e := newTestEnv(t)
	rec := e.doDefinition(http.MethodPost, "/api/definitions", definitionBody("my-tracker", "https://my.example"))
	assertStatus(t, rec, http.StatusCreated)
	if got := decodeJSON[domain.Definition](t, rec); got.Slug != "my-tracker" {
		t.Errorf("created slug = %q, want my-tracker", got.Slug)
	}

	rec = e.do(http.MethodGet, "/api/definitions/my-tracker", nil)
	assertStatus(t, rec, http.StatusOK)
	if got := decodeJSON[domain.Definition](t, rec); got.Slug != "my-tracker" {
		t.Errorf("fetched slug = %q, want my-tracker", got.Slug)
	}
}

func TestCreateDefinitionRejected(t *testing.T) {
	cases := []struct {
		name string
		body map[string]any
		want int
	}{
		{"blank slug", definitionBody("", "https://new.example"), http.StatusBadRequest},
		{"slug with spaces", definitionBody("my tracker", "https://new.example"), http.StatusBadRequest},
		{"slug with path", definitionBody("../escape", "https://new.example"), http.StatusBadRequest},
		{"mixed-case slug", definitionBody("My-Tracker", "https://new.example"), http.StatusBadRequest},
		{"duplicate slug", definitionBody("existing", "https://new.example"), http.StatusConflict},
		// Slugs are lower-case only, so this is an invalid slug rather than a clash with "existing".
		{"upper-case copy of existing slug", definitionBody("EXISTING", "https://new.example"), http.StatusBadRequest},
		{"duplicate url", definitionBody("new", "https://existing.example"), http.StatusConflict},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			e := newTestEnv(t)
			e.addDefinition(&domain.Definition{Slug: "existing", Name: "Existing", DefaultURLs: []string{"https://existing.example"}})
			rec := e.doDefinition(http.MethodPost, "/api/definitions", c.body)
			if rec.Code != c.want {
				t.Errorf("status = %d, want %d (body %q)", rec.Code, c.want, rec.Body.String())
			}
		})
	}
}

func TestPutDefinition(t *testing.T) {
	// The slug is a required field of a definition; the path doesn't fill it in.
	t.Run("missing slug in body", func(t *testing.T) {
		e := newTestEnv(t)
		rec := e.doDefinition(http.MethodPut, "/api/definitions/my-tracker", definitionBody("", "https://my.example"))
		assertStatus(t, rec, http.StatusBadRequest)
		assertStatus(t, e.do(http.MethodGet, "/api/definitions/my-tracker", nil), http.StatusNotFound)
	})
	t.Run("matching slug in body", func(t *testing.T) {
		e := newTestEnv(t)
		rec := e.doDefinition(http.MethodPut, "/api/definitions/my-tracker", definitionBody("my-tracker", "https://my.example"))
		assertStatus(t, rec, http.StatusOK)
	})
	t.Run("mismatched slug in body", func(t *testing.T) {
		e := newTestEnv(t)
		rec := e.doDefinition(http.MethodPut, "/api/definitions/my-tracker", definitionBody("other", "https://my.example"))
		assertStatus(t, rec, http.StatusBadRequest)
		assertStatus(t, e.do(http.MethodGet, "/api/definitions/other", nil), http.StatusNotFound)
	})
}

// YAML definitions carry their slug, so one can be exported and created again as-is.
func TestDefinitionYAMLRoundTrip(t *testing.T) {
	e := newTestEnv(t)
	body := "name: My Tracker\nslug: my-tracker\ndefaultUrls:\n  - https://my.example\n"
	req := httptest.NewRequest(http.MethodPost, "/api/definitions", strings.NewReader(body))
	req.Header.Set("Content-Type", "application/yaml")
	rec := httptest.NewRecorder()
	e.mux.ServeHTTP(rec, req)
	assertStatus(t, rec, http.StatusCreated)

	rec = e.do(http.MethodGet, "/api/definitions/my-tracker?format=yaml", nil)
	assertStatus(t, rec, http.StatusOK)
	if !strings.Contains(rec.Body.String(), "slug: my-tracker") {
		t.Errorf("exported yaml has no slug:\n%s", rec.Body.String())
	}

	t.Run("without slug", func(t *testing.T) {
		req := httptest.NewRequest(http.MethodPost, "/api/definitions", strings.NewReader("name: No Slug\ndefaultUrls:\n  - https://none.example\n"))
		req.Header.Set("Content-Type", "application/yaml")
		rec := httptest.NewRecorder()
		e.mux.ServeHTTP(rec, req)
		assertStatus(t, rec, http.StatusBadRequest)
	})
}

// The editor saves tracker event mappings as JSON and definitions are exported and
// imported as YAML. The mapping comes back the same through both, and a definition
// with a bad mapping is refused rather than stored.
func TestDefinitionTrackerEventsRoundTrip(t *testing.T) {
	want := map[domain.TrackerEventKind]domain.TrackerEventExtractor{
		domain.FreeleechEvent: {
			Active: &domain.FieldExtractor{Path: domain.StringList{"is_global_free_leech"}},
			EndsAt: &domain.TimeExtractor{
				FieldExtractor: domain.FieldExtractor{Path: domain.StringList{"global_free_leech_until"}},
				Format:         "1/2/2006 3:04 PM MST",
				Location:       "America/New_York",
			},
		},
		domain.PersonalFreeleechEvent: {
			Active: &domain.FieldExtractor{Path: domain.StringList{"personal_free_leech"}},
		},
	}
	body := func(events any) map[string]any {
		b := definitionBody("fl-tracker", "https://fl.example")
		b["steps"] = []map[string]any{{
			"name":     "freeleech",
			"request":  map[string]any{"path": "/api/events"},
			"response": map[string]any{"tracker_events": events},
		}}
		return b
	}
	stepEvents := func(t *testing.T, e *testEnv) map[domain.TrackerEventKind]domain.TrackerEventExtractor {
		t.Helper()
		rec := e.do(http.MethodGet, "/api/definitions/fl-tracker", nil)
		assertStatus(t, rec, http.StatusOK)
		def := decodeJSON[domain.Definition](t, rec)
		if len(def.Steps) != 1 {
			t.Fatalf("steps = %+v, want one", def.Steps)
		}
		return def.Steps[0].Response.TrackerEvents
	}

	t.Run("json and yaml", func(t *testing.T) {
		e := newTestEnv(t)
		assertStatus(t, e.doDefinition(http.MethodPost, "/api/definitions", body(want)), http.StatusCreated)
		if got := stepEvents(t, e); !reflect.DeepEqual(got, want) {
			t.Fatalf("after json create:\nGOT:  %#v\nWANT: %#v", got, want)
		}

		rec := e.do(http.MethodGet, "/api/definitions/fl-tracker?format=yaml", nil)
		assertStatus(t, rec, http.StatusOK)
		exported := rec.Body.String()
		if !strings.Contains(exported, "trackerEvents:") || !strings.Contains(exported, "endsAt:") {
			t.Errorf("exported yaml doesn't use the definition file's keys:\n%s", exported)
		}

		req := httptest.NewRequest(http.MethodPut, "/api/definitions/fl-tracker", strings.NewReader(exported))
		req.Header.Set("Content-Type", "application/yaml")
		rec = httptest.NewRecorder()
		e.mux.ServeHTTP(rec, req)
		assertStatus(t, rec, http.StatusOK)
		if got := stepEvents(t, e); !reflect.DeepEqual(got, want) {
			t.Errorf("after yaml re-import:\nGOT:  %#v\nWANT: %#v", got, want)
		}
	})

	refused := []struct {
		name   string
		events map[string]any
	}{
		{"unknown kind", map[string]any{"double_upload": map[string]any{"ends_at": map[string]any{"path": "until"}}}},
		{"neither flag nor end time", map[string]any{"freeleech": map[string]any{}}},
		{"unknown location", map[string]any{"freeleech": map[string]any{"ends_at": map[string]any{"path": "until", "location": "Mars/Olympus_Mons"}}}},
		{"zone name in format without location", map[string]any{"freeleech": map[string]any{"ends_at": map[string]any{"path": "until", "format": "1/2/2006 3:04 PM MST"}}}},
	}
	for _, c := range refused {
		t.Run("refuses "+c.name, func(t *testing.T) {
			e := newTestEnv(t)
			assertStatus(t, e.doDefinition(http.MethodPost, "/api/definitions", body(c.events)), http.StatusBadRequest)
			assertStatus(t, e.do(http.MethodGet, "/api/definitions/fl-tracker", nil), http.StatusNotFound)
		})
	}
}
