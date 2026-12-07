package app

import (
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/TrackerSquared/TrackerSquared/internal/domain"
)

const importURL = "/api/prowlarr/import"

// importEnv is an app pointed at a fake Prowlarr (api key "key") whose indexers are:
//
//	10 Alpha    the fake alpha site, with an API key
//	20 Keyless  keyless.example, no API key
//	30 Beta     beta.example, with an API key
//	50 Script   script.example, with an API key, but its definition has no API steps
//
// alpha, keyless and beta have definitions with API steps; script has none. No
// tracker exists yet.
type importEnv struct {
	*testEnv
	// alphaURL is the alpha indexer's baseUrl, as the imported tracker stores it.
	alphaURL    string
	prowlarrURL string
}

// newImportEnv builds an importEnv whose alpha site answers with site. A nil site
// means the alpha site is down.
func newImportEnv(t *testing.T, site http.HandlerFunc) *importEnv {
	t.Helper()
	siteSrv := httptest.NewServer(site)
	if site == nil {
		siteSrv.Close()
	} else {
		t.Cleanup(siteSrv.Close)
	}
	alphaURL := siteSrv.URL + "/"

	indexers := fmt.Sprintf(`[
		{"id": 10, "name": "Alpha", "indexerUrls": [%[1]q],
		 "fields": [{"name": "baseUrl", "value": %[1]q}, {"name": "apikey", "value": "alpha-secret"}]},
		{"id": 20, "name": "Keyless", "indexerUrls": ["https://keyless.example/"],
		 "fields": [{"name": "baseUrl", "value": "https://keyless.example/"}, {"name": "apikey"}]},
		{"id": 30, "name": "Beta", "indexerUrls": ["https://beta.example/"],
		 "fields": [{"name": "baseUrl", "value": "https://beta.example/"}, {"name": "apikey", "value": "beta-secret"}]},
		{"id": 50, "name": "Script", "indexerUrls": ["https://script.example/"],
		 "fields": [{"name": "baseUrl", "value": "https://script.example/"}, {"name": "apikey", "value": "script-secret"}]}
	]`, alphaURL)
	prowlarr := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Header.Get("X-Api-Key") != "key" {
			w.WriteHeader(http.StatusUnauthorized)
			return
		}
		if r.Method != http.MethodGet || r.URL.Path != "/api/v1/indexer" {
			w.WriteHeader(http.StatusNotFound)
			return
		}
		w.Header().Set("Content-Type", "application/json")
		fmt.Fprint(w, indexers)
	}))
	t.Cleanup(prowlarr.Close)

	e := newTestEnv(t)
	for _, def := range []*domain.Definition{
		{Slug: "alpha", Name: "Alpha", DefaultURLs: []string{siteSrv.URL}, Steps: []domain.StepsDef{statsStep()}},
		{Slug: "keyless", Name: "Keyless", DefaultURLs: []string{"https://keyless.example"}, Steps: []domain.StepsDef{statsStep()}},
		{Slug: "beta", Name: "Beta", DefaultURLs: []string{"https://beta.example"}, Steps: []domain.StepsDef{statsStep()}},
		{Slug: "script", Name: "Script", DefaultURLs: []string{"https://script.example"}},
	} {
		e.addDefinition(def)
	}
	assertStatus(t, e.do(http.MethodPut, "/api/prowlarr/credentials", map[string]any{"url": prowlarr.URL, "api_key": "key"}), http.StatusNoContent)
	return &importEnv{testEnv: e, alphaURL: alphaURL, prowlarrURL: prowlarr.URL}
}

func importBody(slug string, ids ...int64) map[string]any {
	return map[string]any{"tracker_slug": slug, "prowlarr_ids": ids}
}

type importResponse struct {
	Tracker struct {
		Slug string `json:"slug"`
		Name string `json:"name"`
	} `json:"tracker"`
	CredentialStatus string `json:"credential_status"`
}

func decodeImport(t *testing.T, rec *httptest.ResponseRecorder) importResponse {
	t.Helper()
	var resp importResponse
	if err := json.Unmarshal(rec.Body.Bytes(), &resp); err != nil {
		t.Fatalf("decode %s: %v", rec.Body.String(), err)
	}
	return resp
}

func TestImportCandidatesHandler(t *testing.T) {
	e := newImportEnv(t, respond(http.StatusOK, fakeStatsBody))

	rec := e.do(http.MethodGet, importURL, nil)
	assertStatus(t, rec, http.StatusOK)
	if strings.Contains(rec.Body.String(), "secret") {
		t.Errorf("candidates contain a secret: %s", rec.Body.String())
	}
	var got []struct {
		ProwlarrID int64   `json:"prowlarr_id"`
		Slug       *string `json:"slug"`
	}
	if err := json.Unmarshal(rec.Body.Bytes(), &got); err != nil {
		t.Fatalf("decode: %v", err)
	}
	if len(got) != 4 {
		t.Errorf("got %d candidates, want 4: %s", len(got), rec.Body.String())
	}
}

// Errors from Prowlarr itself, on both endpoints.
func TestImportProwlarrErrors(t *testing.T) {
	for _, req := range []struct {
		method string
		body   any
	}{
		{http.MethodGet, nil},
		{http.MethodPost, importBody("alpha", 10)},
	} {
		t.Run(req.method, func(t *testing.T) {
			t.Run("not configured", func(t *testing.T) {
				e := newTestEnv(t)
				assertStatus(t, e.do(req.method, importURL, req.body), http.StatusBadRequest)
			})
			// 403, never 401: the frontend takes a 401 as its own session ending.
			t.Run("prowlarr refuses the key", func(t *testing.T) {
				e := newImportEnv(t, respond(http.StatusOK, fakeStatsBody))
				assertStatus(t, e.do(http.MethodPut, "/api/prowlarr/credentials", map[string]any{"url": e.prowlarrURL, "api_key": "wrong"}), http.StatusNoContent)
				assertStatus(t, e.do(req.method, importURL, req.body), http.StatusForbidden)
			})
			t.Run("prowlarr unreachable", func(t *testing.T) {
				e := newTestEnv(t)
				down := httptest.NewServer(http.NotFoundHandler())
				down.Close()
				assertStatus(t, e.do(http.MethodPut, "/api/prowlarr/credentials", map[string]any{"url": down.URL, "api_key": "key"}), http.StatusNoContent)
				assertStatus(t, e.do(req.method, importURL, req.body), http.StatusBadGateway)
			})
		})
	}
}

func TestImportRequestErrors(t *testing.T) {
	cases := []struct {
		name string
		body any
		want int
	}{
		{"malformed json", `{"tracker_slug":`, http.StatusBadRequest},
		{"unknown field", map[string]any{"tracker_slug": "alpha", "prowlarr_ids": []int64{10}, "extra": 1}, http.StatusBadRequest},
		{"missing slug", map[string]any{"prowlarr_ids": []int64{10}}, http.StatusBadRequest},
		{"no ids", importBody("alpha"), http.StatusBadRequest},
		{"unknown id", importBody("alpha", 10, 999), http.StatusNotFound},
		{"slug disagrees with indexer", importBody("beta", 10), http.StatusBadRequest},
		{"indexers for two trackers", importBody("alpha", 10, 30), http.StatusBadRequest},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			e := newImportEnv(t, respond(http.StatusOK, fakeStatsBody))
			assertStatus(t, e.do(http.MethodPost, importURL, c.body), c.want)
			if n := e.rowCount("trackers", "1=1"); n != 0 {
				t.Errorf("%d trackers exist after a refused import", n)
			}
		})
	}
}

func TestImportConflicts(t *testing.T) {
	t.Run("tracker already exists", func(t *testing.T) {
		e := newImportEnv(t, respond(http.StatusOK, fakeStatsBody))
		assertStatus(t, e.do(http.MethodPost, importURL, importBody("alpha", 10)), http.StatusCreated)
		assertStatus(t, e.do(http.MethodPost, importURL, importBody("alpha", 10)), http.StatusConflict)
	})
	t.Run("another tracker has the url", func(t *testing.T) {
		e := newImportEnv(t, respond(http.StatusOK, fakeStatsBody))
		e.addDefinition(&domain.Definition{Slug: "other", Name: "Other", DefaultURLs: []string{"https://other.example"}})
		e.seedTrackerWithURL("other", e.alphaURL, true)
		assertStatus(t, e.do(http.MethodPost, importURL, importBody("alpha", 10)), http.StatusConflict)
	})
}

// The import succeeds whatever happens to the credentials; the status says what did.
func TestImportCredentialStatus(t *testing.T) {
	cases := []struct {
		name string
		site http.HandlerFunc
		slug string
		id   int64
		want domain.CredentialStatus
	}{
		{"key accepted", respond(http.StatusOK, fakeStatsBody), "alpha", 10, domain.SavedCreds},
		{"no key in prowlarr", respond(http.StatusOK, fakeStatsBody), "keyless", 20, domain.MissingCreds},
		{"definition has no api steps", respond(http.StatusOK, fakeStatsBody), "script", 50, domain.NotNeededCreds},
		{"tracker refuses the key", respond(http.StatusUnauthorized, `{}`), "alpha", 10, domain.RejectedCreds},
		{"tracker down", nil, "alpha", 10, domain.UnreachableCreds},
		{"tracker answers unexpectedly", respond(http.StatusOK, `{"nothing":"useful"}`), "alpha", 10, domain.UnexpectedCreds},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			e := newImportEnv(t, c.site)
			rec := e.do(http.MethodPost, importURL, importBody(c.slug, c.id))
			assertStatus(t, rec, http.StatusCreated)
			resp := decodeImport(t, rec)
			if resp.Tracker.Slug != c.slug {
				t.Errorf("tracker slug = %q, want %s", resp.Tracker.Slug, c.slug)
			}
			if resp.CredentialStatus != string(c.want) {
				t.Errorf("credential_status = %q, want %q", resp.CredentialStatus, c.want)
			}
			wantCreds := 0
			if c.want == domain.SavedCreds {
				wantCreds = 1
			}
			if n := e.rowCount("credentials", "tracker_slug = ?", c.slug); n != wantCreds {
				t.Errorf("%d credential rows saved, want %d", n, wantCreds)
			}
		})
	}
}
