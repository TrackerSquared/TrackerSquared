package handler

import (
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/TrackerSquared/TrackerSquared/internal/domain"
)

// --- qui links ---------------------------------------------------------------------------

func quiURL(trackerID int64) string { return fmt.Sprintf("/api/trackers/%d/qui", trackerID) }

func quiLink(urls []string, metrics ...string) map[string]any {
	return map[string]any{"tracker_urls": urls, "sync_metrics": metrics}
}

func (e *testEnv) getQuiLink(trackerID int64) domain.QuiTracker {
	e.t.Helper()
	rec := e.do(http.MethodGet, quiURL(trackerID), nil)
	assertStatus(e.t, rec, http.StatusOK)
	return decodeJSON[domain.QuiTracker](e.t, rec)
}

func TestQuiLink(t *testing.T) {
	e := newTestEnv(t)
	tr := e.seedTracker("one", true)
	if rec := e.do(http.MethodGet, quiURL(tr.ID), nil); rec.Code != http.StatusNotFound {
		t.Errorf("GET with no link = %d, want 404", rec.Code)
	}

	assertStatus(t, e.do(http.MethodPost, quiURL(tr.ID), quiLink([]string{"one.example"}, "upload")), http.StatusNoContent)
	if got := e.getQuiLink(tr.ID); got.TrackerID != tr.ID || strings.Join(got.TrackerUrls, ",") != "one.example" || strings.Join(got.SyncMetrics, ",") != "upload" {
		t.Errorf("after POST = %+v", got)
	}
	if rec := e.do(http.MethodPost, quiURL(tr.ID), quiLink([]string{"other.example"}, "upload")); rec.Code != http.StatusConflict {
		t.Errorf("second POST = %d, want 409", rec.Code)
	}

	assertStatus(t, e.do(http.MethodPut, quiURL(tr.ID), quiLink([]string{"one.example", "two.example"}, "upload", "download")), http.StatusNoContent)
	if got := e.getQuiLink(tr.ID); strings.Join(got.TrackerUrls, ",") != "one.example,two.example" || strings.Join(got.SyncMetrics, ",") != "upload,download" {
		t.Errorf("after PUT = %+v", got)
	}

	assertStatus(t, e.do(http.MethodDelete, quiURL(tr.ID), nil), http.StatusNoContent)
	if rec := e.do(http.MethodGet, quiURL(tr.ID), nil); rec.Code != http.StatusNotFound {
		t.Errorf("GET after DELETE = %d, want 404", rec.Code)
	}
}

// PUT creates the link when there isn't one.
func TestQuiLinkPutCreates(t *testing.T) {
	e := newTestEnv(t)
	tr := e.seedTracker("one", true)
	assertStatus(t, e.do(http.MethodPut, quiURL(tr.ID), quiLink([]string{"one.example"}, "seeding")), http.StatusNoContent)
	if got := e.getQuiLink(tr.ID); strings.Join(got.SyncMetrics, ",") != "seeding" {
		t.Errorf("after PUT = %+v", got)
	}
}

func TestQuiLinkRejected(t *testing.T) {
	cases := []struct {
		name string
		body any
		bug  string
	}{
		{"malformed json", `{"tracker_urls":`, ""},
		{"unknown field", map[string]any{"tracker_urls": []string{"a.example"}, "sync_metrics": []string{"upload"}, "colour": "red"}, ""},
		{"no tracker urls", quiLink([]string{}, "upload"), "B59: "},
		{"no sync metrics", quiLink([]string{"a.example"}), "B59: "},
		{"unknown sync metric", quiLink([]string{"a.example"}, "karma"), "B59: "},
		{"other tracker id", map[string]any{"tracker_id": 999, "tracker_urls": []string{"a.example"}, "sync_metrics": []string{"upload"}}, "B15: "},
	}
	for _, c := range cases {
		for _, method := range []string{http.MethodPost, http.MethodPut} {
			t.Run(c.name+" "+method, func(t *testing.T) {
				e := newTestEnv(t)
				tr := e.seedTracker("one", true)
				before := e.snapshotTables("qui_trackers")
				if rec := e.do(method, quiURL(tr.ID), c.body); rec.Code != http.StatusBadRequest {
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
		if rec := e.do(method, quiURL(999), quiLink([]string{"a.example"}, "upload")); rec.Code != http.StatusNotFound {
			t.Errorf("%s unknown tracker = %d, want 404", method, rec.Code)
		}
	}
	if rec := e.do(http.MethodDelete, quiURL(tr.ID), nil); rec.Code != http.StatusNotFound {
		t.Errorf("B58: DELETE with no link = %d, want 404", rec.Code)
	}
}

// --- prowlarr links ----------------------------------------------------------------------

func prowlarrURL(trackerID int64) string { return fmt.Sprintf("/api/trackers/%d/prowlarr", trackerID) }

func (e *testEnv) prowlarrIDs(trackerID int64) string {
	e.t.Helper()
	rows, err := e.db.Query(`SELECT prowlarr_id FROM prowlarr_indexers WHERE tracker_id = ? ORDER BY prowlarr_id`, trackerID)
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
	assertStatus(t, e.do(http.MethodPost, prowlarrURL(other.ID), map[string]any{"prowlarr_ids": []int64{9}}), http.StatusNoContent)

	assertStatus(t, e.do(http.MethodPost, prowlarrURL(tr.ID), map[string]any{"prowlarr_ids": []int64{1, 2}}), http.StatusNoContent)
	if got := e.prowlarrIDs(tr.ID); got != "1,2" {
		t.Errorf("after POST = %s, want 1,2", got)
	}
	assertStatus(t, e.do(http.MethodPost, prowlarrURL(tr.ID), map[string]any{"prowlarr_ids": []int64{3}}), http.StatusNoContent)
	if got := e.prowlarrIDs(tr.ID); got != "1,2,3" {
		t.Errorf("after adding 3 = %s, want 1,2,3", got)
	}
	assertStatus(t, e.do(http.MethodPut, prowlarrURL(tr.ID), map[string]any{"prowlarr_ids": []int64{5}}), http.StatusNoContent)
	if got := e.prowlarrIDs(tr.ID); got != "5" {
		t.Errorf("after PUT = %s, want 5", got)
	}
	assertStatus(t, e.do(http.MethodDelete, prowlarrURL(tr.ID), nil), http.StatusNoContent)
	if got := e.prowlarrIDs(tr.ID); got != "" {
		t.Errorf("after DELETE = %s, want none", got)
	}
	if got := e.prowlarrIDs(other.ID); got != "9" {
		t.Errorf("other tracker's links = %s, want 9", got)
	}
}

// B58: adding an indexer that's already linked is a conflict, not silently ignored, and
// removing links that don't exist is a 404.
func TestProwlarrLinkConflictsAndMissing(t *testing.T) {
	e := newTestEnv(t)
	tr := e.seedTracker("one", true)
	assertStatus(t, e.do(http.MethodPost, prowlarrURL(tr.ID), map[string]any{"prowlarr_ids": []int64{1}}), http.StatusNoContent)
	before := e.snapshotTables("prowlarr_indexers")
	for name, ids := range map[string][]int64{"already linked": {1}, "repeated in the request": {2, 2}} {
		if rec := e.do(http.MethodPost, prowlarrURL(tr.ID), map[string]any{"prowlarr_ids": ids}); rec.Code != http.StatusConflict && rec.Code != http.StatusBadRequest {
			t.Errorf("B58: %s: status = %d, want 409 or 400", name, rec.Code)
		}
		e.assertTablesUnchanged(before)
	}
	assertStatus(t, e.do(http.MethodDelete, prowlarrURL(tr.ID), nil), http.StatusNoContent)
	if rec := e.do(http.MethodDelete, prowlarrURL(tr.ID), nil); rec.Code != http.StatusNotFound {
		t.Errorf("B58: DELETE with no links = %d, want 404", rec.Code)
	}
	for _, method := range []string{http.MethodGet, http.MethodPost, http.MethodPut, http.MethodDelete} {
		if rec := e.do(method, prowlarrURL(999), map[string]any{"prowlarr_ids": []int64{1}}); rec.Code != http.StatusNotFound {
			t.Errorf("%s unknown tracker = %d, want 404", method, rec.Code)
		}
	}
}

// B60: asking prowlarr or qui for anything before they are set up is a 400, like a sync
// without credentials.
func TestIntegrationsNotConfigured(t *testing.T) {
	e := newTestEnv(t)
	tr := e.seedTracker("one", true)
	assertStatus(t, e.do(http.MethodPost, prowlarrURL(tr.ID), map[string]any{"prowlarr_ids": []int64{1}}), http.StatusNoContent)
	for _, path := range []string{"/api/prowlarr/indexers", "/api/prowlarr/sync-profiles", prowlarrURL(tr.ID), "/api/qui/trackers-configuration"} {
		if rec := e.do(http.MethodGet, path, nil); rec.Code != http.StatusBadRequest {
			t.Errorf("B60: GET %s = %d, want 400", path, rec.Code)
		}
	}
	// with no links there's nothing to ask prowlarr
	other := e.seedTracker("two", true)
	rec := e.do(http.MethodGet, prowlarrURL(other.ID), nil)
	assertStatus(t, rec, http.StatusOK)
	if body := strings.TrimSpace(rec.Body.String()); body != "[]" {
		t.Errorf("GET with no links = %s, want []", body)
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

// fakeQuiAPI answers /api/version and /api/tracker-customizations for api key "key".
func fakeQuiAPI(t *testing.T) *httptest.Server {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Header.Get("X-Api-Key") != "key" {
			w.WriteHeader(http.StatusUnauthorized)
			return
		}
		switch r.URL.Path {
		case "/api/version":
			fmt.Fprint(w, `{"version":"1.0.0"}`)
		case "/api/tracker-customizations":
			fmt.Fprint(w, `[{"id":1,"displayName":"One","domains":["one.example","one.org"]},{"id":2,"displayName":"Empty","domains":[]}]`)
		default:
			w.WriteHeader(http.StatusNotFound)
		}
	}))
	t.Cleanup(srv.Close)
	return srv
}

func TestQuiCredentialsTestAndUse(t *testing.T) {
	e := newTestEnv(t)
	qui := fakeQuiAPI(t)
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
			t.Errorf("%s%s: status = %d, want %d", c.bug, c.name, rec.Code, c.want)
		}
		e.assertTablesUnchanged(before)
	}

	// once saved, the new credentials are used straight away
	assertStatus(t, e.do(http.MethodPut, "/api/qui/credentials", map[string]any{"url": qui.URL, "api_key": "key"}), http.StatusNoContent)
	rec := e.do(http.MethodGet, "/api/qui/trackers-configuration", nil)
	assertStatus(t, rec, http.StatusOK)
	got := decodeJSON[map[string][]string](t, rec)
	if len(got) != 1 || strings.Join(got["One"], ",") != "one.example,one.org" {
		t.Errorf("trackers configuration = %v, want One's domains only", got)
	}
	// testing with no key uses the stored one
	if rec := e.do(http.MethodPost, "/api/qui/credentials/test", map[string]any{"url": qui.URL}); rec.Code != http.StatusOK {
		t.Errorf("test with the stored key = %d, want 200", rec.Code)
	}
}
