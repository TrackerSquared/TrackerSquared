package app

import (
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/TrackerSquared/TrackerSquared/internal/domain"
)

// --- qui links ---------------------------------------------------------------------------

func quiURL(trackerSlug string) string { return fmt.Sprintf("/api/trackers/%s/qui", trackerSlug) }

func quiLink(group string, metrics ...string) map[string]any {
	return map[string]any{"group_name": group, "sync_metrics": metrics}
}

func (e *testEnv) getQuiLink(trackerSlug string) domain.QuiTracker {
	e.t.Helper()
	rec := e.do(http.MethodGet, quiURL(trackerSlug), nil)
	assertStatus(e.t, rec, http.StatusOK)
	return decodeJSON[domain.QuiTracker](e.t, rec)
}

func TestQuiLink(t *testing.T) {
	e := newTestEnv(t)
	tr := e.seedTracker("one", true)
	if rec := e.do(http.MethodGet, quiURL(tr.Slug), nil); rec.Code != http.StatusNotFound {
		t.Errorf("GET with no link = %d, want 404", rec.Code)
	}

	assertStatus(t, e.do(http.MethodPost, quiURL(tr.Slug), quiLink("One", "seedsize")), http.StatusNoContent)
	if got := e.getQuiLink(tr.Slug); got.TrackerSlug != tr.Slug || got.GroupName != "One" || strings.Join(got.SyncMetrics, ",") != "seedsize" {
		t.Errorf("after POST = %+v", got)
	}
	if rec := e.do(http.MethodPost, quiURL(tr.Slug), quiLink("Other", "seedsize")); rec.Code != http.StatusConflict {
		t.Errorf("second POST = %d, want 409", rec.Code)
	}

	// the group name comes back exactly as sent, spaces and punctuation included
	assertStatus(t, e.do(http.MethodPut, quiURL(tr.Slug), quiLink(`Two "HD" Trackers`, "seedsize", "seeding")), http.StatusNoContent)
	if got := e.getQuiLink(tr.Slug); got.GroupName != `Two "HD" Trackers` || strings.Join(got.SyncMetrics, ",") != "seedsize,seeding" {
		t.Errorf("after PUT = %+v", got)
	}

	assertStatus(t, e.do(http.MethodDelete, quiURL(tr.Slug), nil), http.StatusNoContent)
	if rec := e.do(http.MethodGet, quiURL(tr.Slug), nil); rec.Code != http.StatusNotFound {
		t.Errorf("GET after DELETE = %d, want 404", rec.Code)
	}
}

// PUT creates the link when there isn't one.
func TestQuiLinkPutCreates(t *testing.T) {
	e := newTestEnv(t)
	tr := e.seedTracker("one", true)
	assertStatus(t, e.do(http.MethodPut, quiURL(tr.Slug), quiLink("One", "seeding")), http.StatusNoContent)
	if got := e.getQuiLink(tr.Slug); strings.Join(got.SyncMetrics, ",") != "seeding" {
		t.Errorf("after PUT = %+v", got)
	}
}

func TestQuiLinkRejected(t *testing.T) {
	cases := []struct {
		name string
		body any
		bug  string
	}{
		{"malformed json", `{"group_name":`, ""},
		{"unknown field", map[string]any{"group_name": "A", "sync_metrics": []string{"seedsize"}, "colour": "red"}, ""},
		{"old tracker_urls field", map[string]any{"tracker_urls": []string{"a.example"}, "sync_metrics": []string{"seedsize"}}, ""},
		{"no group name", map[string]any{"sync_metrics": []string{"seedsize"}}, "B59: "},
		{"empty group name", quiLink("", "seedsize"), "B59: "},
		{"no sync metrics", quiLink("A"), "B59: "},
		{"unknown sync metric", quiLink("A", "karma"), "B59: "},
		{"upload is no longer a qui metric", quiLink("A", "upload"), ""},
		{"download is no longer a qui metric", quiLink("A", "seedsize", "download"), ""},
		{"other tracker slug", map[string]any{"tracker_slug": "other", "group_name": "A", "sync_metrics": []string{"seedsize"}}, "B15: "},
	}
	for _, c := range cases {
		for _, method := range []string{http.MethodPost, http.MethodPut} {
			t.Run(c.name+" "+method, func(t *testing.T) {
				e := newTestEnv(t)
				tr := e.seedTracker("one", true)
				before := e.snapshotTables("qui_trackers")
				if rec := e.do(method, quiURL(tr.Slug), c.body); rec.Code != http.StatusBadRequest {
					t.Errorf("%sstatus = %d, want 400", c.bug, rec.Code)
				}
				e.assertTablesUnchanged(before)
			})
		}
	}
}

func TestQuiLinkUnknownTrackerAndMissingLink(t *testing.T) {
	e := newTestEnv(t)
	tr := e.seedTracker("one", true)
	for _, method := range []string{http.MethodGet, http.MethodPost, http.MethodPut, http.MethodDelete} {
		if rec := e.do(method, quiURL("missing"), quiLink("A", "seedsize")); rec.Code != http.StatusNotFound {
			t.Errorf("%s unknown tracker = %d, want 404", method, rec.Code)
		}
	}
	if rec := e.do(http.MethodDelete, quiURL(tr.Slug), nil); rec.Code != http.StatusNotFound {
		t.Errorf("B58: DELETE with no link = %d, want 404", rec.Code)
	}
}

// --- prowlarr links ----------------------------------------------------------------------

func prowlarrURL(trackerSlug string) string {
	return fmt.Sprintf("/api/trackers/%s/prowlarr", trackerSlug)
}

func (e *testEnv) prowlarrIDs(trackerSlug string) string {
	e.t.Helper()
	rows, err := e.db.Query(`SELECT prowlarr_id FROM prowlarr_indexers WHERE tracker_slug = ? ORDER BY prowlarr_id`, trackerSlug)
	if err != nil {
		e.t.Fatalf("query prowlarr ids: %v", err)
	}
	if err = rows.Err(); err != nil {
		e.t.Fatalf("query prowlarr ids: %v", err)
	}
	defer rows.Close()
	var ids []string
	for rows.Next() {
		var id int64
		rows.Scan(&id)
		ids = append(ids, fmt.Sprint(id))
	}
	return strings.Join(ids, ",")
}

func TestProwlarrLinks(t *testing.T) {
	e := newTestEnv(t)
	tr := e.seedTracker("one", true)
	other := e.seedTracker("two", true)
	assertStatus(t, e.do(http.MethodPost, prowlarrURL(other.Slug), map[string]any{"prowlarr_ids": []int64{9}}), http.StatusNoContent)

	assertStatus(t, e.do(http.MethodPost, prowlarrURL(tr.Slug), map[string]any{"prowlarr_ids": []int64{1, 2}}), http.StatusNoContent)
	if got := e.prowlarrIDs(tr.Slug); got != "1,2" {
		t.Errorf("after POST = %s, want 1,2", got)
	}
	assertStatus(t, e.do(http.MethodPost, prowlarrURL(tr.Slug), map[string]any{"prowlarr_ids": []int64{3}}), http.StatusNoContent)
	if got := e.prowlarrIDs(tr.Slug); got != "1,2,3" {
		t.Errorf("after adding 3 = %s, want 1,2,3", got)
	}
	assertStatus(t, e.do(http.MethodPut, prowlarrURL(tr.Slug), map[string]any{"prowlarr_ids": []int64{5}}), http.StatusNoContent)
	if got := e.prowlarrIDs(tr.Slug); got != "5" {
		t.Errorf("after PUT = %s, want 5", got)
	}
	assertStatus(t, e.do(http.MethodDelete, prowlarrURL(tr.Slug), nil), http.StatusNoContent)
	if got := e.prowlarrIDs(tr.Slug); got != "" {
		t.Errorf("after DELETE = %s, want none", got)
	}
	if got := e.prowlarrIDs(other.Slug); got != "9" {
		t.Errorf("other tracker's links = %s, want 9", got)
	}
}

// B58: adding an indexer that's already linked is a conflict, not silently ignored, and
// removing links that don't exist is a 404.
func TestProwlarrLinkConflictsAndMissing(t *testing.T) {
	e := newTestEnv(t)
	tr := e.seedTracker("one", true)
	assertStatus(t, e.do(http.MethodPost, prowlarrURL(tr.Slug), map[string]any{"prowlarr_ids": []int64{1}}), http.StatusNoContent)
	before := e.snapshotTables("prowlarr_indexers")
	for name, ids := range map[string][]int64{"already linked": {1}, "repeated in the request": {2, 2}} {
		if rec := e.do(http.MethodPost, prowlarrURL(tr.Slug), map[string]any{"prowlarr_ids": ids}); rec.Code != http.StatusConflict && rec.Code != http.StatusBadRequest {
			t.Errorf("B58: %s: status = %d, want 409 or 400", name, rec.Code)
		}
		e.assertTablesUnchanged(before)
	}
	assertStatus(t, e.do(http.MethodDelete, prowlarrURL(tr.Slug), nil), http.StatusNoContent)
	if rec := e.do(http.MethodDelete, prowlarrURL(tr.Slug), nil); rec.Code != http.StatusNotFound {
		t.Errorf("B58: DELETE with no links = %d, want 404", rec.Code)
	}
	for _, method := range []string{http.MethodGet, http.MethodPost, http.MethodPut, http.MethodDelete} {
		if rec := e.do(method, prowlarrURL("missing"), map[string]any{"prowlarr_ids": []int64{1}}); rec.Code != http.StatusNotFound {
			t.Errorf("%s unknown tracker = %d, want 404", method, rec.Code)
		}
	}
}

// B60: asking prowlarr or qui for anything before they are set up is a 400, like a sync
// without credentials.
func TestIntegrationsNotConfigured(t *testing.T) {
	e := newTestEnv(t)
	tr := e.seedTracker("one", true)
	assertStatus(t, e.do(http.MethodPost, prowlarrURL(tr.Slug), map[string]any{"prowlarr_ids": []int64{1}}), http.StatusNoContent)
	for _, path := range []string{"/api/prowlarr/indexers", "/api/prowlarr/sync-profiles", prowlarrURL(tr.Slug), "/api/qui/groups"} {
		if rec := e.do(http.MethodGet, path, nil); rec.Code != http.StatusBadRequest {
			t.Errorf("B60: GET %s = %d, want 400", path, rec.Code)
		}
	}
	// with no links there's nothing to ask prowlarr
	other := e.seedTracker("two", true)
	rec := e.do(http.MethodGet, prowlarrURL(other.Slug), nil)
	assertStatus(t, rec, http.StatusOK)
	if body := strings.TrimSpace(rec.Body.String()); body != `{"indexers":[],"missing_ids":[]}` {
		t.Errorf("GET with no links = %s, want no indexers and no missing ids", body)
	}
}

// fakeProwlarrAPI lists only indexer 1, so a link to indexer 2 is one Prowlarr has lost.
// The api key is "key".
func fakeProwlarrAPI(t *testing.T) *httptest.Server {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Header.Get("X-Api-Key") != "key" {
			w.WriteHeader(http.StatusUnauthorized)
			return
		}
		if r.URL.Path != "/api/v1/indexer" {
			w.WriteHeader(http.StatusNotFound)
			return
		}
		fmt.Fprint(w, `[{"id":1,"name":"One","enable":true,"appProfileId":1}]`)
	}))
	t.Cleanup(srv.Close)
	return srv
}

// A link to an indexer Prowlarr no longer has is reported as missing; the rest still
// show.
func TestProwlarrTrackerIndexersMissing(t *testing.T) {
	e := newTestEnv(t)
	prowlarr := fakeProwlarrAPI(t)
	assertStatus(t, e.do(http.MethodPut, "/api/prowlarr/credentials", map[string]any{"url": prowlarr.URL, "api_key": "key"}), http.StatusNoContent)

	tr := e.seedTracker("one", true)
	assertStatus(t, e.do(http.MethodPost, prowlarrURL(tr.Slug), map[string]any{"prowlarr_ids": []int64{1, 2}}), http.StatusNoContent)
	rec := e.do(http.MethodGet, prowlarrURL(tr.Slug), nil)
	assertStatus(t, rec, http.StatusOK)
	got := decodeJSON[struct {
		Indexers []struct {
			ID   int64  `json:"id"`
			Name string `json:"name"`
		} `json:"indexers"`
		MissingIDs []int64 `json:"missing_ids"`
	}](t, rec)
	if len(got.Indexers) != 1 || got.Indexers[0].ID != 1 || got.Indexers[0].Name != "One" {
		t.Errorf("indexers = %+v, want just indexer 1", got.Indexers)
	}
	if len(got.MissingIDs) != 1 || got.MissingIDs[0] != 2 {
		t.Errorf("missing_ids = %v, want [2]", got.MissingIDs)
	}
	if ids := e.prowlarrIDs(tr.Slug); ids != "1,2" {
		t.Errorf("links after GET = %s, want 1,2 (reading doesn't unlink)", ids)
	}
}

// Prowlarr erroring is its fault, not ours: a bad gateway, not a list of missing indexers.
func TestProwlarrTrackerIndexersProwlarrError(t *testing.T) {
	e := newTestEnv(t)
	failing := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(http.StatusInternalServerError)
	}))
	t.Cleanup(failing.Close)
	assertStatus(t, e.do(http.MethodPut, "/api/prowlarr/credentials", map[string]any{"url": failing.URL, "api_key": "key"}), http.StatusNoContent)

	tr := e.seedTracker("one", true)
	assertStatus(t, e.do(http.MethodPost, prowlarrURL(tr.Slug), map[string]any{"prowlarr_ids": []int64{1}}), http.StatusNoContent)
	if rec := e.do(http.MethodGet, prowlarrURL(tr.Slug), nil); rec.Code != http.StatusBadGateway {
		t.Errorf("Prowlarr erroring = %d %s, want 502", rec.Code, strings.TrimSpace(rec.Body.String()))
	}
}

// With Prowlarr unreachable, a tracker's indexers are a bad gateway, not missing.
func TestProwlarrTrackerIndexersUnreachable(t *testing.T) {
	e := newTestEnv(t)
	closed := httptest.NewServer(http.NotFoundHandler())
	closed.Close()
	assertStatus(t, e.do(http.MethodPut, "/api/prowlarr/credentials", map[string]any{"url": closed.URL, "api_key": "key"}), http.StatusNoContent)

	tr := e.seedTracker("one", true)
	assertStatus(t, e.do(http.MethodPost, prowlarrURL(tr.Slug), map[string]any{"prowlarr_ids": []int64{1}}), http.StatusNoContent)
	if rec := e.do(http.MethodGet, prowlarrURL(tr.Slug), nil); rec.Code != http.StatusBadGateway {
		t.Errorf("Prowlarr unreachable = %d %s, want 502", rec.Code, strings.TrimSpace(rec.Body.String()))
	}
}

// --- qui / prowlarr credentials ----------------------------------------------------------

func TestIntegrationCredentials(t *testing.T) {
	for _, svc := range []string{"qui", "prowlarr"} {
		t.Run(svc, func(t *testing.T) {
			e := newTestEnv(t)
			credsURL := "/api/" + svc + "/credentials"
			if rec := e.do(http.MethodGet, credsURL, nil); rec.Code != http.StatusNotFound {
				t.Errorf("GET with nothing stored = %d, want 404", rec.Code)
			}
			if rec := e.do(http.MethodPut, credsURL, map[string]any{"url": "http://svc.example"}); rec.Code != http.StatusBadRequest {
				t.Errorf("PUT without a key and none stored = %d, want 400", rec.Code)
			}

			assertStatus(t, e.do(http.MethodPut, credsURL, map[string]any{"url": "http://svc.example", "api_key": "secret-key"}), http.StatusNoContent)
			rec := e.do(http.MethodGet, credsURL, nil)
			assertStatus(t, rec, http.StatusOK)
			if got := decodeJSON[map[string]any](t, rec); got["url"] != "http://svc.example" || strings.Contains(rec.Body.String(), "secret-key") {
				t.Errorf("GET = %s, want the url and no key", rec.Body.String())
			}
			var raw string
			if err := e.db.QueryRow(`SELECT value FROM app_settings WHERE key = ?`, svc+"_api_key").Scan(&raw); err != nil || raw == "secret-key" {
				t.Errorf("stored key = %q (%v), want it encrypted", raw, err)
			}

			// a new url without a key keeps the stored key
			assertStatus(t, e.do(http.MethodPut, credsURL, map[string]any{"url": "http://new.example"}), http.StatusNoContent)
			var after string
			e.db.QueryRow(`SELECT value FROM app_settings WHERE key = ?`, svc+"_api_key").Scan(&after)
			if after != raw {
				t.Errorf("key changed when only the url was sent")
			}

			// a new key without a url keeps the stored url and stores the new key
			assertStatus(t, e.do(http.MethodPut, credsURL, map[string]any{"api_key": "other-key"}), http.StatusNoContent)
			rec = e.do(http.MethodGet, credsURL, nil)
			assertStatus(t, rec, http.StatusOK)
			if got := decodeJSON[map[string]any](t, rec); got["url"] != "http://new.example" {
				t.Errorf("GET after key-only PUT = %s, want url http://new.example", rec.Body.String())
			}
			var rotated string
			e.db.QueryRow(`SELECT value FROM app_settings WHERE key = ?`, svc+"_api_key").Scan(&rotated)
			if rotated == "" || rotated == raw {
				t.Errorf("key not replaced when only the key was sent")
			}

			assertStatus(t, e.do(http.MethodDelete, credsURL, nil), http.StatusNoContent)
			if rec := e.do(http.MethodGet, credsURL, nil); rec.Code != http.StatusNotFound {
				t.Errorf("GET after DELETE = %d, want 404", rec.Code)
			}
			if n := e.rowCount("app_settings", "key LIKE ?", svc+"_%"); n != 0 {
				t.Errorf("%d %s settings left after DELETE", n, svc)
			}
		})
	}
}

// B61: bad credential requests are 4xx and change nothing; deleting what isn't there isn't a
// server error.
func TestIntegrationCredentialsRejected(t *testing.T) {
	for _, svc := range []string{"qui", "prowlarr"} {
		t.Run(svc, func(t *testing.T) {
			e := newTestEnv(t)
			credsURL := "/api/" + svc + "/credentials"
			before := e.snapshotTables("app_settings")
			for name, body := range map[string]any{
				"empty url":     map[string]any{"url": "", "api_key": "k"},
				"no url":        map[string]any{"api_key": "k"},
				"unknown field": map[string]any{"url": "http://svc.example", "api_key": "k", "user": "me"},
			} {
				if rec := e.do(http.MethodPut, credsURL, body); rec.Code != http.StatusBadRequest {
					t.Errorf("B61: PUT %s = %d, want 400", name, rec.Code)
				}
			}
			e.assertTablesUnchanged(before)
			if rec := e.do(http.MethodDelete, credsURL, nil); rec.Code != http.StatusNoContent && rec.Code != http.StatusNotFound {
				t.Errorf("B61: DELETE with nothing stored = %d, want 204 or 404", rec.Code)
			}
		})
	}
}

// fakeQuiAPI answers /api/version (reporting version), /api/instances and each
// instance's tracker groups for api key "key". It has two instances that both seed
// group "One".
func fakeQuiAPI(t *testing.T, version string) *httptest.Server {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Header.Get("X-Api-Key") != "key" {
			w.WriteHeader(http.StatusUnauthorized)
			return
		}
		switch r.URL.Path {
		case "/api/version":
			fmt.Fprintf(w, `{"version":%q,"updateAvailable":false}`, version)
		case "/api/instances":
			fmt.Fprint(w, `[{"id":1},{"id":2}]`)
		case "/api/instances/1/tracker-groups":
			fmt.Fprint(w, `{"groups":[{"group":"One","torrents":2,"size":1000,"uploaded":50},{"group":"Empty","torrents":0,"size":0,"uploaded":0}]}`)
		case "/api/instances/2/tracker-groups":
			fmt.Fprint(w, `{"groups":[{"group":"One","torrents":1,"size":24,"uploaded":5}]}`)
		default:
			w.WriteHeader(http.StatusNotFound)
		}
	}))
	t.Cleanup(srv.Close)
	return srv
}

func TestQuiCredentialsTestAndUse(t *testing.T) {
	e := newTestEnv(t)
	qui := fakeQuiAPI(t, "v1.36.0")
	closed := httptest.NewServer(http.NotFoundHandler())
	closed.Close()

	cases := []struct {
		name string
		body map[string]any
		want int
		bug  string
	}{
		{"good key", map[string]any{"url": qui.URL, "api_key": "key"}, http.StatusOK, ""},
		{"bad key", map[string]any{"url": qui.URL, "api_key": "nope"}, http.StatusForbidden, ""},
		{"no key and none stored", map[string]any{"url": qui.URL}, http.StatusBadRequest, ""},
		{"unreachable", map[string]any{"url": closed.URL, "api_key": "key"}, http.StatusBadGateway, "B61: "},
	}
	for _, c := range cases {
		before := e.snapshotTables("app_settings")
		if rec := e.do(http.MethodPost, "/api/qui/credentials/test", c.body); rec.Code != c.want {
			t.Errorf("%s%s: status = %d %s, want %d", c.bug, c.name, rec.Code, strings.TrimSpace(rec.Body.String()), c.want)
		}
		e.assertTablesUnchanged(before)
	}

	// once saved, the new credentials are used straight away
	assertStatus(t, e.do(http.MethodPut, "/api/qui/credentials", map[string]any{"url": qui.URL, "api_key": "key"}), http.StatusNoContent)
	rec := e.do(http.MethodGet, "/api/qui/groups", nil)
	assertStatus(t, rec, http.StatusOK)
	got := decodeJSON[map[string]struct {
		Group    string `json:"group"`
		Torrents int    `json:"torrents"`
		Size     int64  `json:"size"`
	}](t, rec)
	if len(got) != 2 || got["One"].Group != "One" || got["One"].Torrents != 3 || got["One"].Size != 1024 {
		t.Errorf("groups = %+v, want One (3 torrents, 1024 bytes, summed over both instances) and Empty", got)
	}
	if g, ok := got["Empty"]; !ok || g.Torrents != 0 {
		t.Errorf("Empty group = %+v (present %v), want listed with 0 torrents", g, ok)
	}
	if strings.Contains(rec.Body.String(), "upload") {
		t.Errorf("groups = %s, want no upload figures", rec.Body.String())
	}
	// testing with no key uses the stored one
	if rec := e.do(http.MethodPost, "/api/qui/credentials/test", map[string]any{"url": qui.URL}); rec.Code != http.StatusOK {
		t.Errorf("test with the stored key = %d, want 200", rec.Code)
	}
}

// Testing credentials against a qui older than 1.36.0 is the user's problem to fix, so it
// is a 4xx that says the version is the issue, not a server error.
func TestQuiCredentialsTestOldVersion(t *testing.T) {
	for _, version := range []string{"v1.35.0", "v1.0.0"} {
		t.Run(version, func(t *testing.T) {
			e := newTestEnv(t)
			qui := fakeQuiAPI(t, version)
			before := e.snapshotTables("app_settings")
			rec := e.do(http.MethodPost, "/api/qui/credentials/test", map[string]any{"url": qui.URL, "api_key": "key"})
			if rec.Code < 400 || rec.Code >= 500 || rec.Code == http.StatusForbidden {
				t.Errorf("status = %d, want a 4xx other than bad credentials", rec.Code)
			}
			if !strings.Contains(strings.ToLower(rec.Body.String()), "version") {
				t.Errorf("body = %q, want it to mention the version", strings.TrimSpace(rec.Body.String()))
			}
			e.assertTablesUnchanged(before)
		})
	}
}
