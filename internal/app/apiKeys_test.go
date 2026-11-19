package app

import (
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/TrackerSquared/TrackerSquared/internal/domain"
)

// keysEnv is the full router behind the auth middleware, with the user signed in.
type keysEnv struct {
	*testEnv
	session *http.Cookie
}

func newKeysEnv(t *testing.T) *keysEnv {
	t.Helper()
	e := newTestEnv(t)
	return &keysEnv{testEnv: e, session: e.session}
}

// withSession sends a request through the auth middleware as the signed-in user.
func (e *keysEnv) withSession(method, path string, body any) *httptest.ResponseRecorder {
	e.t.Helper()
	req := e.newRequest(method, path, body)
	req.AddCookie(e.session)
	rec := httptest.NewRecorder()
	e.server.ServeHTTP(rec, req)
	return rec
}

func (e *keysEnv) keyCount() int {
	e.t.Helper()
	var n int
	if err := e.db.QueryRow(`SELECT COUNT(*) FROM api_keys`).Scan(&n); err != nil {
		e.t.Fatalf("count keys: %v", err)
	}
	return n
}

func (e *keysEnv) mustKey(scope domain.KeyScope) (int64, string) {
	e.t.Helper()
	id, key, err := e.auth.CreateKey(e.ctx, "script", []string{string(scope)})
	if err != nil {
		e.t.Fatalf("CreateKey(%s): %v", scope, err)
	}
	return id, key
}

type createdKey struct {
	ID  int64  `json:"id"`
	Key string `json:"key"`
}

// ---- managing keys ----

func TestAPIKeysCreateListRevoke(t *testing.T) {
	e := newKeysEnv(t)

	rec := e.withSession(http.MethodPost, "/api/auth/keys", map[string]any{"name": "backup script", "scopes": []string{string(domain.TrackersReadScope)}})
	assertStatus(t, rec, http.StatusCreated)
	created := decodeJSON[createdKey](t, rec)
	if created.ID == 0 || !strings.HasPrefix(created.Key, "t2_") {
		t.Fatalf("created = %+v, want an id and a t2_ key", created)
	}
	assertStatus(t, e.doWithKey(created.Key, http.MethodGet, "/api/trackers", nil), http.StatusOK)

	rec = e.withSession(http.MethodGet, "/api/auth/keys", nil)
	assertStatus(t, rec, http.StatusOK)
	listed := decodeJSON[[]map[string]any](t, rec)
	if len(listed) != 1 || listed[0]["name"] != "backup script" || listed[0]["id"] != float64(created.ID) {
		t.Fatalf("listed = %v, want the one new key", listed)
	}
	if scopes, ok := listed[0]["scopes"].([]any); !ok || len(scopes) != 1 || scopes[0] != string(domain.TrackersReadScope) {
		t.Errorf("scopes = %#v, want [%q]", listed[0]["scopes"], domain.TrackersReadScope)
	}
	if _, ok := listed[0]["hash"]; ok {
		t.Error("the list includes the key's hash")
	}
	if strings.Contains(rec.Body.String(), created.Key) {
		t.Error("the list includes the plaintext key")
	}

	assertStatus(t, e.withSession(http.MethodDelete, fmt.Sprintf("/api/auth/keys/%d", created.ID), nil), http.StatusNoContent)
	assertStatus(t, e.doWithKey(created.Key, http.MethodGet, "/api/trackers", nil), http.StatusUnauthorized)
	assertStatus(t, e.withSession(http.MethodDelete, fmt.Sprintf("/api/auth/keys/%d", created.ID), nil), http.StatusNotFound)
	if n := e.keyCount(); n != 0 {
		t.Errorf("keys = %d after revoking, want 0", n)
	}
}

func TestAPIKeysListEmptyIsEmptyArray(t *testing.T) {
	e := newKeysEnv(t)
	rec := e.withSession(http.MethodGet, "/api/auth/keys", nil)
	assertStatus(t, rec, http.StatusOK)
	if got := strings.TrimSpace(rec.Body.String()); got != "[]" {
		t.Errorf("body = %s, want []", got)
	}
}

func TestAPIKeysCreateRejectsBadInput(t *testing.T) {
	cases := map[string]any{
		"malformed json":  `{"name": "x",`,
		"unknown field":   map[string]any{"name": "x", "scopes": []string{string(domain.TrackersReadScope)}, "admin": true},
		"empty name":      map[string]any{"name": "", "scopes": []string{string(domain.TrackersReadScope)}},
		"blank name":      map[string]any{"name": "  ", "scopes": []string{string(domain.TrackersReadScope)}},
		"missing scopes":  map[string]any{"name": "x"},
		"no scopes":       map[string]any{"name": "x", "scopes": []string{}},
		"unknown scope":   map[string]any{"name": "x", "scopes": []string{"admin"}},
		"scope as string": map[string]any{"name": "x", "scopes": string(domain.TrackersReadScope)},
	}
	for name, body := range cases {
		t.Run(name, func(t *testing.T) {
			e := newKeysEnv(t)
			assertStatus(t, e.withSession(http.MethodPost, "/api/auth/keys", body), http.StatusBadRequest)
			if n := e.keyCount(); n != 0 {
				t.Errorf("keys = %d, want 0", n)
			}
		})
	}
}

func TestAPIKeysDeleteBadIDIsBadRequest(t *testing.T) {
	e := newKeysEnv(t)
	assertStatus(t, e.withSession(http.MethodDelete, "/api/auth/keys/abc", nil), http.StatusBadRequest)
}

// A leaked key must not be able to make more keys, list them or revoke the others.
func TestAPIKeysEndpointsNeedASession(t *testing.T) {
	e := newKeysEnv(t)
	otherID, _ := e.mustKey(domain.TrackersReadScope)
	_, key, err := e.auth.CreateKey(e.ctx, "everything", allScopeNames())
	if err != nil {
		t.Fatalf("CreateKey: %v", err)
	}

	for _, c := range []struct {
		method, path string
		body         any
	}{
		{http.MethodGet, "/api/auth/keys", nil},
		{http.MethodPost, "/api/auth/keys", map[string]any{"name": "x", "scopes": []string{string(domain.TrackersReadScope)}}},
		{http.MethodDelete, fmt.Sprintf("/api/auth/keys/%d", otherID), nil},
	} {
		t.Run(c.method, func(t *testing.T) {
			assertStatus(t, e.doWithKey(key, c.method, c.path, c.body), http.StatusForbidden)
		})
	}
	if n := e.keyCount(); n != 2 {
		t.Errorf("keys = %d, want the 2 there were", n)
	}
}

// The account endpoints belong to the person, not to tools, whatever the key's scopes.
func TestAPIKeysCannotChangePassword(t *testing.T) {
	e := newKeysEnv(t)
	_, key, err := e.auth.CreateKey(e.ctx, "everything", allScopeNames())
	if err != nil {
		t.Fatalf("CreateKey: %v", err)
	}
	rec := e.doWithKey(key, http.MethodPost, "/api/auth/password", map[string]string{"old_password": authTestPass, "new_password": "something else"})
	assertStatus(t, rec, http.StatusForbidden)
	if _, err := e.auth.Login(e.ctx, domain.UserWithPassword{Username: authTestUser, Password: authTestPass}); err != nil {
		t.Errorf("password changed by an API key: %v", err)
	}
}

// ---- using keys ----

// A key reaches the routes its scopes cover.
func TestAPIKeysScopedKeyReachesItsRoutes(t *testing.T) {
	e := newKeysEnv(t)
	e.seedTracker("abc", true)
	_, key := e.mustKey(domain.TrackersReadScope)
	rec := e.doWithKey(key, http.MethodGet, "/api/trackers", nil)
	assertStatus(t, rec, http.StatusOK)
	if !strings.Contains(rec.Body.String(), "abc") {
		t.Errorf("tracker list = %s, want tracker abc", rec.Body.String())
	}
}

// A key gets 403 on a route its scopes don't cover, and nothing changes.
func TestAPIKeysScopedKeyIsForbiddenElsewhere(t *testing.T) {
	e := newKeysEnv(t)
	tr := e.seedTracker("abc", true)
	_, key := e.mustKey(domain.TrackersReadScope)
	assertStatus(t, e.doWithKey(key, http.MethodDelete, fmt.Sprintf("/api/trackers/%s", tr.Slug), nil), http.StatusForbidden)
	assertStatus(t, e.doWithKey(key, http.MethodGet, "/api/settings", nil), http.StatusForbidden)
	if _, err := e.trackers.GetTracker(e.ctx, tr.Slug); err != nil {
		t.Errorf("tracker removed by a read-only key: %v", err)
	}
}

// D1: an ingest key (the kind embedded in a script running on a tracker's site) reaches
// nothing but ingest.
func TestAPIKeysIngestKeyReachesNothingElse(t *testing.T) {
	e := newKeysEnv(t)
	tr := e.seedTracker("abc", true)
	_, userscriptKey, err := e.auth.CreateUserscriptKey(e.ctx, "abc", "test browser")
	if err != nil {
		t.Fatalf("CreateUserscriptKey: %v", err)
	}
	_, manualKey := e.mustKey(domain.IngestScope)

	for name, key := range map[string]string{"userscript key": userscriptKey, "manual ingest key": manualKey} {
		for _, c := range []struct{ method, path string }{
			{http.MethodGet, "/api/trackers"},
			{http.MethodGet, fmt.Sprintf("/api/trackers/%s", tr.Slug)},
			{http.MethodDelete, fmt.Sprintf("/api/trackers/%s", tr.Slug)},
			{http.MethodGet, "/api/settings"},
			{http.MethodGet, "/api/auth/me"},
		} {
			t.Run(name+" "+c.method+" "+c.path, func(t *testing.T) {
				assertStatus(t, e.doWithKey(key, c.method, c.path, nil), http.StatusForbidden)
			})
		}
	}
	if _, err := e.trackers.GetTracker(e.ctx, tr.Slug); err != nil {
		t.Errorf("tracker removed by an ingest key: %v", err)
	}
}

// Anything that isn't a live key is 401, never a server error.
func TestAPIKeysBadKeysAreUnauthorized(t *testing.T) {
	e := newKeysEnv(t)
	revokedID, revoked := e.mustKey(domain.TrackersReadScope)
	if err := e.auth.DeleteKey(e.ctx, revokedID); err != nil {
		t.Fatalf("DeleteKey: %v", err)
	}
	for name, key := range map[string]string{
		"garbage":     "hello",
		"well formed": "t2_" + strings.Repeat("A", len(revoked)-3),
		"revoked":     revoked,
	} {
		t.Run(name, func(t *testing.T) {
			assertStatus(t, e.doWithKey(key, http.MethodGet, "/api/trackers", nil), http.StatusUnauthorized)
		})
	}
}

// A bad key isn't rescued by a good session: the caller asked to use the key.
func TestAPIKeysBadKeyWithSessionIsUnauthorized(t *testing.T) {
	e := newKeysEnv(t)
	req := e.newRequest(http.MethodGet, "/api/trackers", nil)
	req.Header.Set("Authorization", "Bearer nope")
	req.AddCookie(e.session)
	rec := httptest.NewRecorder()
	e.server.ServeHTTP(rec, req)
	assertStatus(t, rec, http.StatusUnauthorized)
}

// ---- ingest ----

func TestIngestKeyForAnotherTrackerIsForbidden(t *testing.T) {
	e := newIngestEnv(t)
	other := e.seedTracker("other", true)
	e.seedSource(other.Slug, domain.UserscriptSource, 3600)

	rec := e.doWithKey(e.key, http.MethodPost, "/api/trackers/other/ingest", success(ingestBase, nil))
	assertStatus(t, rec, http.StatusForbidden)
	if n := e.rowCount("data_points", ""); n != 0 {
		t.Errorf("data_points rows = %d, want 0", n)
	}
}

// A hand-made ingest key isn't tied to one tracker.
func TestIngestManualIngestKeyReachesAnyTracker(t *testing.T) {
	e := newIngestEnv(t)
	_, key, err := e.auth.CreateKey(e.ctx, "ingester", []string{string(domain.IngestScope)})
	if err != nil {
		t.Fatalf("CreateKey: %v", err)
	}
	rec := e.doWithKey(key, http.MethodPost, "/api/trackers/"+e.tracker.Slug+"/ingest", success(ingestBase, nil))
	assertStatus(t, rec, http.StatusNoContent)
	if n := e.rowCount("data_points", ""); n != 1 {
		t.Errorf("data_points rows = %d, want 1", n)
	}
}

// Ingest is for scripts with keys. A session cookie can't be used on it, which is what
// makes it safe to exempt from cross-origin protection.
func TestIngestRefusesSessionCookie(t *testing.T) {
	t.Skip("CSRF and session ingest are to be decided separately")
	e := newIngestEnv(t)
	req := e.newRequest(http.MethodPost, "/api/trackers/"+e.tracker.Slug+"/ingest", success(ingestBase, nil))
	req.AddCookie(e.session)
	rec := httptest.NewRecorder()
	e.server.ServeHTTP(rec, req)
	assertStatus(t, rec, http.StatusForbidden)
	if n := e.rowCount("data_points", ""); n != 0 {
		t.Errorf("data_points rows = %d, want 0", n)
	}
}

// End to end: the key in a downloaded userscript can send data for its tracker.
func TestDownloadedUserscriptKeyCanIngest(t *testing.T) {
	e := newKeysEnv(t)
	tr := e.seedTracker("blutopia", true)
	e.seedSource(tr.Slug, domain.UserscriptSource, 3600)

	rec := e.withSession(http.MethodPost, "/api/auth/keys/userscripts", map[string]string{"slug": "blutopia"})
	assertStatus(t, rec, http.StatusCreated)
	installKey := decodeJSON[createdKey](t, rec).Key

	rec = e.doWithKey(installKey, http.MethodGet, "/userscripts/blutopia.user.js?api_key="+installKey, nil)
	assertStatus(t, rec, http.StatusOK)
	key := embeddedKey(t, rec.Body.String())

	rec = e.doWithKey(key, http.MethodPost, "/api/trackers/blutopia/ingest", success(ingestBase, nil))
	assertStatus(t, rec, http.StatusNoContent)
	if n := e.rowCount("data_points", ""); n != 1 {
		t.Errorf("data_points rows = %d, want 1", n)
	}
}

// allScopeNames is every scope a key can have, as the API receives them.
func allScopeNames() []string {
	var names []string
	for s := range domain.AllScopes() {
		names = append(names, string(s))
	}
	return names
}
