package app

import (
	"fmt"
	"github.com/TrackerSquared/TrackerSquared/internal/domain"
	"maps"
	"net/http"
	"strings"
	"testing"
)

// partialStatsBody has upload readable, downloaded unparseable, seedbonus absent and seeding null.
const partialStatsBody = `{"user":{"uploaded":1000,"downloaded":"lots","seeding":null}}`

type testCredentialsBody struct {
	Warnings []struct {
		Step    string `json:"step"`
		Field   string `json:"field"`
		Kind    string `json:"kind"`
		Message string `json:"message"`
	} `json:"warnings"`
}

func credsURL(trackerSlug string) string {
	return fmt.Sprintf("/api/trackers/%s/credentials", trackerSlug)
}

func (e *testEnv) storedCreds(trackerSlug string) *domain.Credentials {
	e.t.Helper()
	c, err := e.credRepo.GetByTrackerSlug(e.ctx, trackerSlug)
	if err != nil {
		return nil
	}
	return c
}

// upstreamCases are the tracker responses both save and test must map the same way.
var upstreamCases = []struct {
	name    string
	handler http.HandlerFunc
	closed  bool
	want    int
	bug     string
}{
	{"401 rejected", respond(http.StatusUnauthorized, `{}`), false, http.StatusUnprocessableEntity, ""},
	{"403 rejected", respond(http.StatusForbidden, `{}`), false, http.StatusUnprocessableEntity, ""},
	{"500 upstream error", respond(http.StatusInternalServerError, `{}`), false, http.StatusBadGateway, ""},
	{"unreachable", nil, true, http.StatusBadGateway, ""},
	{"no mapped field readable", respond(http.StatusOK, `{"user":{}}`), false, http.StatusBadGateway, "B14: "},
	{"not json", respond(http.StatusOK, `<html>log in</html>`), false, http.StatusBadGateway, "B14: "},
}

func TestSaveNewCredentials(t *testing.T) {
	e := newTestEnv(t)
	site := e.newFakeSite("crd", nil)

	rec := e.do(http.MethodPatch, credsURL(site.tracker.Slug), map[string]any{"username": "me", "api_key": "abcd-secret-1234"})
	assertStatus(t, rec, http.StatusNoContent)
	if n := site.requests.Load(); n != 1 {
		t.Errorf("upstream requests = %d, want 1 (credentials tested before saving)", n)
	}
	if got := site.lastAPIKey.Load(); got != "abcd-secret-1234" {
		t.Errorf("tested with X-Api-Key %v, want the new key", got)
	}
	if c := e.storedCreds(site.tracker.Slug); c == nil || c.Username != "me" || c.APIKey != "abcd-secret-1234" {
		t.Errorf("stored credentials = %v, want username me with the new key", c)
	}

	rec = e.do(http.MethodGet, credsURL(site.tracker.Slug), nil)
	assertStatus(t, rec, http.StatusOK)
	got := decodeJSON[map[string]any](t, rec)
	if got["username"] != "me" || got["api_key"] != "****1234" || got["password"] != "" {
		t.Errorf("GET credentials = %v, want username me, api_key ****1234, empty password", got)
	}
	if strings.Contains(rec.Body.String(), "abcd-secret") {
		t.Errorf("GET credentials leaked the secret: %s", rec.Body.String())
	}
}

// A response missing some fields still proves the credentials work, so they are saved.
func TestSaveCredentialsPartialResponse(t *testing.T) {
	e := newTestEnv(t)
	site := e.newFakeSite("crd", respond(http.StatusOK, partialStatsBody))
	assertStatus(t, e.do(http.MethodPatch, credsURL(site.tracker.Slug), map[string]any{"api_key": "key"}), http.StatusNoContent)
	if c := e.storedCreds(site.tracker.Slug); c == nil || c.APIKey != "key" {
		t.Errorf("stored credentials = %v, want the new key", c)
	}
}

// Credentials the tracker doesn't accept are never stored.
func TestSaveCredentialsFailuresStoreNothing(t *testing.T) {
	for _, c := range upstreamCases {
		t.Run(c.name, func(t *testing.T) {
			e := newTestEnv(t)
			site := e.newFakeSite("crd", c.handler)
			if c.closed {
				site.srv.Close()
			}
			before := e.snapshotTables("credentials")
			rec := e.do(http.MethodPatch, credsURL(site.tracker.Slug), map[string]any{"api_key": "key"})
			if rec.Code != c.want {
				t.Errorf("%sstatus = %d, want %d; body: %s", c.bug, rec.Code, c.want, strings.TrimSpace(rec.Body.String()))
			}
			e.assertTablesUnchanged(before)
		})
	}
}

// A partial update keeps the other stored fields, re-tests with the merged credentials, and
// leaves the old credentials alone if that test fails.
func TestPartialCredentialUpdate(t *testing.T) {
	t.Run("success merges", func(t *testing.T) {
		e := newTestEnv(t)
		site := e.newFakeSite("crd", nil)
		e.seedCreds(domain.Credentials{TrackerSlug: site.tracker.Slug, Username: "old", Password: "pw", APIKey: "stored-key"})

		assertStatus(t, e.do(http.MethodPatch, credsURL(site.tracker.Slug), map[string]any{"username": "new"}), http.StatusNoContent)
		if got := site.lastAPIKey.Load(); got != "stored-key" {
			t.Errorf("tested with X-Api-Key %v, want the stored key", got)
		}
		c := e.storedCreds(site.tracker.Slug)
		if c == nil || c.Username != "new" || c.Password != "pw" || c.APIKey != "stored-key" {
			t.Errorf("stored = %v / pw kept %v / key kept %v, want username new with password and key kept", c, c != nil && c.Password == "pw", c != nil && c.APIKey == "stored-key")
		}
	})
	for _, uc := range upstreamCases {
		t.Run("failure keeps old: "+uc.name, func(t *testing.T) {
			e := newTestEnv(t)
			site := e.newFakeSite("crd", uc.handler)
			if uc.closed {
				site.srv.Close()
			}
			e.seedCreds(domain.Credentials{TrackerSlug: site.tracker.Slug, Username: "old", APIKey: "stored-key"})
			before := e.snapshotTables("credentials")
			rec := e.do(http.MethodPatch, credsURL(site.tracker.Slug), map[string]any{"api_key": "new-key"})
			if rec.Code != uc.want {
				t.Errorf("%sstatus = %d, want %d", uc.bug, rec.Code, uc.want)
			}
			e.assertTablesUnchanged(before)
		})
	}
}

// The test endpoint reports what the tracker says and never stores anything.
func TestTestCredentialsNeverPersists(t *testing.T) {
	t.Run("new credentials accepted", func(t *testing.T) {
		e := newTestEnv(t)
		site := e.newFakeSite("crd", nil)
		rec := e.do(http.MethodPost, credsURL(site.tracker.Slug)+"/test", map[string]any{"api_key": "trial"})
		assertStatus(t, rec, http.StatusOK)
		if got := decodeJSON[testCredentialsBody](t, rec); got.Warnings == nil || len(got.Warnings) != 0 {
			t.Errorf("warnings = %v, want an empty list", got.Warnings)
		}
		if got := site.lastAPIKey.Load(); got != "trial" {
			t.Errorf("tested with X-Api-Key %v, want trial", got)
		}
		if c := e.storedCreds(site.tracker.Slug); c != nil {
			t.Errorf("test stored credentials %v", c)
		}
	})
	t.Run("merged with stored credentials", func(t *testing.T) {
		e := newTestEnv(t)
		site := e.newFakeSite("crd", nil)
		e.seedCreds(domain.Credentials{TrackerSlug: site.tracker.Slug, Username: "old", APIKey: "stored-key"})
		before := e.snapshotTables("credentials")
		assertStatus(t, e.do(http.MethodPost, credsURL(site.tracker.Slug)+"/test", map[string]any{"username": "other"}), http.StatusOK)
		if got := site.lastAPIKey.Load(); got != "stored-key" {
			t.Errorf("tested with X-Api-Key %v, want the stored key", got)
		}
		e.assertTablesUnchanged(before)
	})
	t.Run("partial response passes with a warning per unreadable field", func(t *testing.T) {
		e := newTestEnv(t)
		site := e.newFakeSite("crd", respond(http.StatusOK, partialStatsBody))
		before := e.snapshotTables("credentials")
		rec := e.do(http.MethodPost, credsURL(site.tracker.Slug)+"/test", map[string]any{"api_key": "trial"})
		assertStatus(t, rec, http.StatusOK)
		got := map[string]string{}
		for _, w := range decodeJSON[testCredentialsBody](t, rec).Warnings {
			if w.Step != "stats" || w.Message == "" {
				t.Errorf("warning %+v, want step stats and a message", w)
			}
			got[w.Field] = w.Kind
		}
		want := map[string]string{"bonusPoints": "missing", "seeding": "null", "downloaded": "invalid"}
		if !maps.Equal(got, want) {
			t.Errorf("warnings (field: kind) = %v, want %v", got, want)
		}
		e.assertTablesUnchanged(before)
	})
	for _, uc := range upstreamCases {
		t.Run(uc.name, func(t *testing.T) {
			e := newTestEnv(t)
			site := e.newFakeSite("crd", uc.handler)
			if uc.closed {
				site.srv.Close()
			}
			before := e.snapshotTables("credentials")
			rec := e.do(http.MethodPost, credsURL(site.tracker.Slug)+"/test", map[string]any{"api_key": "trial"})
			if rec.Code != uc.want {
				t.Errorf("%sstatus = %d, want %d; body: %s", uc.bug, rec.Code, uc.want, strings.TrimSpace(rec.Body.String()))
			}
			e.assertTablesUnchanged(before)
		})
	}
}

// Requests that can't be tested are rejected without calling the tracker.
func TestCredentialsRejectedUpFront(t *testing.T) {
	cases := []struct {
		name   string
		body   any
		noDef  bool
		want   int
		prefix string
	}{
		{"empty object", map[string]any{}, false, http.StatusBadRequest, ""},
		{"all fields empty", map[string]any{"username": "", "password": "", "api_key": "", "cookies": ""}, false, http.StatusBadRequest, ""},
		{"username only", map[string]any{"username": "me"}, false, http.StatusBadRequest, ""},
		{"unknown field", map[string]any{"api_key": "k", "token": "x"}, false, http.StatusBadRequest, ""},
		{"malformed json", `{"api_key":`, false, http.StatusBadRequest, ""},
		{"tracker with no definition", map[string]any{"api_key": "k"}, true, http.StatusBadRequest, "B31: "},
	}
	for _, c := range cases {
		for _, path := range []string{"", "/test"} {
			method := map[string]string{"": http.MethodPatch, "/test": http.MethodPost}[path]
			t.Run(c.name+" "+method, func(t *testing.T) {
				e := newTestEnv(t)
				site := e.newFakeSite("crd", nil)
				id := site.tracker.Slug
				if c.noDef {
					id = e.seedTrackerWithoutDefinition("nodef", true).Slug
				}
				before := e.snapshotTables("credentials")
				rec := e.do(method, credsURL(id)+path, c.body)
				if rec.Code != c.want {
					t.Errorf("%sstatus = %d, want %d; body: %s", c.prefix, rec.Code, c.want, strings.TrimSpace(rec.Body.String()))
				}
				if n := site.requests.Load(); n != 0 {
					t.Errorf("upstream requests = %d, want 0", n)
				}
				e.assertTablesUnchanged(before)
			})
		}
	}
}

func TestCredentialsUnknownTrackerAndNoneStored(t *testing.T) {
	e := newTestEnv(t)
	tr := e.seedTracker("crd", true)
	assertStatus(t, e.do(http.MethodGet, credsURL("missing"), nil), http.StatusNotFound)
	assertStatus(t, e.do(http.MethodPatch, credsURL("missing"), map[string]any{"api_key": "k"}), http.StatusNotFound)
	assertStatus(t, e.do(http.MethodPost, credsURL("missing")+"/test", map[string]any{"api_key": "k"}), http.StatusNotFound)
	assertStatus(t, e.do(http.MethodGet, credsURL(tr.Slug), nil), http.StatusNotFound)
}
