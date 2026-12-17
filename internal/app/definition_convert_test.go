package app

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"reflect"
	"strings"
	"testing"

	"github.com/TrackerSquared/TrackerSquared/internal/domain"
)

const convertURL = "/api/definitions/convert"

// draftYAML is a definition part way through being written: no slug yet, and
// using the YAML-only shorthands the server reads (a single path as a string,
// a custom metric as just its type, sizes with units).
const draftYAML = `name: Draft Tracker
defaultUrls:
  - https://draft.example
customMetrics:
  monthlyUploads: int
bonusConversion:
  upload:
    tiers:
      - points: 5000
        value: 2 GiB
steps:
  - name: user
    request:
      path: /api/user
      queryParams:
        id: "{{ .Vars.userId }}"
    response:
      bonusPoints:
        path: seedbonus
      custom:
        - key: monthlyUploads
          type: int
          path: monthly
`

func (e *testEnv) convert(format, contentType, body string) *httptest.ResponseRecorder {
	e.t.Helper()
	req := httptest.NewRequest(http.MethodPost, convertURL+"?format="+format, strings.NewReader(body))
	if contentType != "" {
		req.Header.Set("Content-Type", contentType)
	}
	rec := httptest.NewRecorder()
	e.mux.ServeHTTP(rec, req)
	return rec
}

// YAML comes back as the JSON the editor's form uses: snake_case keys, and the
// shorthands read the way the server reads them.
func TestConvertDefinitionYAMLToJSON(t *testing.T) {
	e := newTestEnv(t)
	rec := e.convert("json", "application/yaml", draftYAML)
	assertStatus(t, rec, http.StatusOK)

	var got struct {
		Name            string                           `json:"name"`
		Slug            string                           `json:"slug"`
		DefaultURLs     []string                         `json:"default_urls"`
		CustomMetrics   map[string]struct{ Type string } `json:"custom_metrics"`
		BonusConversion struct {
			Upload struct {
				Tiers []struct {
					Points int64 `json:"points"`
					Value  int64 `json:"value"`
				} `json:"tiers"`
			} `json:"upload"`
		} `json:"bonus_conversion"`
		Steps []struct {
			Request struct {
				QueryParams map[string]string `json:"query_params"`
			} `json:"request"`
			Response struct {
				BonusPoints struct {
					Path []string `json:"path"`
				} `json:"bonus_points"`
			} `json:"response"`
		} `json:"steps"`
	}
	if err := json.Unmarshal(rec.Body.Bytes(), &got); err != nil {
		t.Fatalf("decode %s: %v", rec.Body.String(), err)
	}
	if got.Name != "Draft Tracker" || got.Slug != "" || len(got.DefaultURLs) != 1 {
		t.Errorf("name, slug, urls = %q, %q, %v; want Draft Tracker, no slug, one url", got.Name, got.Slug, got.DefaultURLs)
	}
	if got.CustomMetrics["monthlyUploads"].Type != "int" {
		t.Errorf("custom_metrics = %+v, want monthlyUploads of type int", got.CustomMetrics)
	}
	if tiers := got.BonusConversion.Upload.Tiers; len(tiers) != 1 || tiers[0].Points != 5000 || tiers[0].Value != 2<<30 {
		t.Errorf("tiers = %+v, want 5000 points for 2 GiB in bytes", tiers)
	}
	if len(got.Steps) != 1 || got.Steps[0].Request.QueryParams["id"] != "{{ .Vars.userId }}" ||
		len(got.Steps[0].Response.BonusPoints.Path) != 1 || got.Steps[0].Response.BonusPoints.Path[0] != "seedbonus" {
		t.Errorf("steps = %+v, want the query param kept and the path read as a list", got.Steps)
	}
}

// JSON comes back as YAML that reads back to the same definition.
func TestConvertDefinitionRoundTrip(t *testing.T) {
	e := newTestEnv(t)
	asJSON := e.convert("json", "application/yaml", draftYAML)
	assertStatus(t, asJSON, http.StatusOK)

	asYAML := e.convert("yaml", "application/json", asJSON.Body.String())
	assertStatus(t, asYAML, http.StatusOK)
	if ct := asYAML.Header().Get("Content-Type"); !strings.HasPrefix(ct, "application/yaml") {
		t.Errorf("Content-Type = %q, want application/yaml", ct)
	}
	for _, key := range []string{"defaultUrls:", "bonusPoints:", "queryParams:", "customMetrics:"} {
		if !strings.Contains(asYAML.Body.String(), key) {
			t.Errorf("yaml has no %s:\n%s", key, asYAML.Body.String())
		}
	}

	again := e.convert("json", "application/yaml", asYAML.Body.String())
	assertStatus(t, again, http.StatusOK)
	// No metrics can come back as null or as an empty list (YAML writes
	// "metrics: []"); both mean the same, so they're compared as the same.
	decode := func(raw []byte) domain.Definition {
		var def domain.Definition
		if err := json.Unmarshal(raw, &def); err != nil {
			t.Fatalf("decode %s: %v", raw, err)
		}
		if len(def.Metrics) == 0 {
			def.Metrics = nil
		}
		return def
	}
	if first, second := decode(asJSON.Body.Bytes()), decode(again.Body.Bytes()); !reflect.DeepEqual(first, second) {
		t.Errorf("yaml → json → yaml → json changed the definition\nfirst:  %s\nsecond: %s", asJSON.Body.String(), again.Body.String())
	}
}

// Converting checks the input reads as a definition but not that it's complete
// enough to save, so a draft can move between the editor's views.
func TestConvertDefinitionAllowsIncompleteDrafts(t *testing.T) {
	e := newTestEnv(t)
	for _, c := range []struct{ name, body string }{
		{"no slug", "name: Draft\n"},
		{"step without a path", "slug: draft\nsteps:\n  - name: user\n"},
		{"custom metric not declared", "slug: draft\nsteps:\n  - name: user\n    request:\n      path: /api\n    response:\n      custom:\n        - key: missing\n          type: int\n          path: x\n"},
	} {
		t.Run(c.name, func(t *testing.T) {
			assertStatus(t, e.convert("json", "application/yaml", c.body), http.StatusOK)
		})
	}
}

// Nothing is saved: converting is only a change of format.
func TestConvertDefinitionStoresNothing(t *testing.T) {
	e := newTestEnv(t)
	assertStatus(t, e.convert("json", "application/yaml", "name: Kept Out\nslug: kept-out\ndefaultUrls:\n  - https://out.example\n"), http.StatusOK)
	if _, found := e.registry.Find("kept-out"); found {
		t.Error("the converted definition was added to the registry")
	}
}

// A definition that doesn't read says why and where, so the editor can show it.
func TestConvertDefinitionReportsWhatDoesntRead(t *testing.T) {
	e := newTestEnv(t)
	for _, c := range []struct {
		name, contentType, body string
		wantParts               []string
	}{
		{"unknown yaml key", "application/yaml", "name: X\nslug: x\nbonuspoints: 3\n", []string{"line 3", "bonuspoints"}},
		{"broken yaml", "application/yaml", "name: [unclosed\n", []string{"yaml"}},
		{"unknown json key", "application/json", `{"name":"X","bonusPoints":3}`, []string{"bonusPoints"}},
		{"empty body", "application/yaml", "", []string{"empty"}},
	} {
		t.Run(c.name, func(t *testing.T) {
			rec := e.convert("json", c.contentType, c.body)
			assertStatus(t, rec, http.StatusBadRequest)
			for _, part := range c.wantParts {
				if !strings.Contains(rec.Body.String(), part) {
					t.Errorf("error %q doesn't mention %q", rec.Body.String(), part)
				}
			}
		})
	}
}

func TestConvertDefinitionBadRequests(t *testing.T) {
	e := newTestEnv(t)
	for _, c := range []struct {
		name, format, contentType string
		want                      int
	}{
		{"no format", "", "application/yaml", http.StatusBadRequest},
		{"unknown format", "toml", "application/yaml", http.StatusBadRequest},
		{"no content type", "json", "", http.StatusUnsupportedMediaType},
		{"unsupported content type", "json", "text/plain", http.StatusUnsupportedMediaType},
	} {
		t.Run(c.name, func(t *testing.T) {
			assertStatus(t, e.convert(c.format, c.contentType, "name: X\n"), c.want)
		})
	}
}

func TestConvertDefinitionNeedsReadScope(t *testing.T) {
	e := newTestEnv(t)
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
			req := httptest.NewRequest(http.MethodPost, convertURL+"?format=json", strings.NewReader("name: X\n"))
			req.Header.Set("Content-Type", "application/yaml")
			req.Header.Set("Authorization", "Bearer "+key)
			rec := httptest.NewRecorder()
			e.server.ServeHTTP(rec, req)
			assertStatus(t, rec, c.want)
		})
	}
}
