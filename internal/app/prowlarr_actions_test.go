package app

import (
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"slices"
	"strings"
	"sync"
	"testing"
)

// bulkCall is one PUT /api/v1/indexer/bulk that Prowlarr received.
type bulkCall struct {
	IDs          []int64 `json:"ids"`
	Enable       *bool   `json:"enable"`
	AppProfileID *int64  `json:"appProfileId"`
}

// fakeProwlarrBulk accepts bulk indexer updates for api key "key" and records them.
type fakeProwlarrBulk struct {
	srv   *httptest.Server
	mu    sync.Mutex
	calls []bulkCall
}

func newFakeProwlarrBulk(t *testing.T) *fakeProwlarrBulk {
	f := &fakeProwlarrBulk{}
	f.srv = httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Header.Get("X-Api-Key") != "key" {
			w.WriteHeader(http.StatusUnauthorized)
			return
		}
		if r.Method != http.MethodPut || r.URL.Path != "/api/v1/indexer/bulk" {
			w.WriteHeader(http.StatusNotFound)
			return
		}
		var c bulkCall
		if err := json.NewDecoder(r.Body).Decode(&c); err != nil {
			w.WriteHeader(http.StatusBadRequest)
			return
		}
		f.mu.Lock()
		f.calls = append(f.calls, c)
		f.mu.Unlock()
		fmt.Fprint(w, `[]`)
	}))
	t.Cleanup(f.srv.Close)
	return f
}

func (f *fakeProwlarrBulk) received() []bulkCall {
	f.mu.Lock()
	defer f.mu.Unlock()
	return slices.Clone(f.calls)
}

// setupProwlarr points the app at a fake Prowlarr and links tracker "one" to indexers 1
// and 2, and tracker "two" to indexer 9.
func setupProwlarr(t *testing.T, e *testEnv) *fakeProwlarrBulk {
	t.Helper()
	f := newFakeProwlarrBulk(t)
	assertStatus(t, e.do(http.MethodPut, "/api/prowlarr/credentials", map[string]any{"url": f.srv.URL, "api_key": "key"}), http.StatusNoContent)
	e.seedTracker("one", true)
	e.seedTracker("two", true)
	assertStatus(t, e.do(http.MethodPost, prowlarrURL("one"), map[string]any{"prowlarr_ids": []int64{1, 2}}), http.StatusNoContent)
	assertStatus(t, e.do(http.MethodPost, prowlarrURL("two"), map[string]any{"prowlarr_ids": []int64{9}}), http.StatusNoContent)
	return f
}

func setTrackerActive(payload map[string]string) map[string]any {
	return actionBody("prowlarr", "set_tracker_active", payload)
}

func assertBulk(t *testing.T, got bulkCall, ids []int64, enable bool) {
	t.Helper()
	sorted := slices.Clone(got.IDs)
	slices.Sort(sorted)
	if !slices.Equal(sorted, ids) {
		t.Errorf("bulk ids = %v, want %v", got.IDs, ids)
	}
	if got.Enable == nil || *got.Enable != enable {
		t.Errorf("bulk enable = %v, want %v", got.Enable, enable)
	}
}

// set_tracker_active, as the Prowlarr card's Enable All / Disable All sends it, switches
// every indexer linked to that tracker, and only those.
func TestSetTrackerActiveAction(t *testing.T) {
	e := newTestEnv(t)
	f := setupProwlarr(t, e)

	rec := e.do(http.MethodPost, "/api/actions/execute", setTrackerActive(map[string]string{"tracker_slugs": "one", "set_active": "false"}))
	if rec.Code != http.StatusNoContent {
		t.Fatalf("disable all = %d %s, want 204", rec.Code, strings.TrimSpace(rec.Body.String()))
	}
	rec = e.do(http.MethodPost, "/api/actions/execute", setTrackerActive(map[string]string{"tracker_slugs": "one", "set_active": "true"}))
	if rec.Code != http.StatusNoContent {
		t.Fatalf("enable all = %d %s, want 204", rec.Code, strings.TrimSpace(rec.Body.String()))
	}

	calls := f.received()
	if len(calls) != 2 {
		t.Fatalf("prowlarr received %d bulk requests, want 2: %+v", len(calls), calls)
	}
	assertBulk(t, calls[0], []int64{1, 2}, false)
	assertBulk(t, calls[1], []int64{1, 2}, true)
}

// A set_tracker_active that can't be carried out because of what was sent is a 4xx, and
// Prowlarr is never asked to change anything.
func TestSetTrackerActiveActionRejected(t *testing.T) {
	cases := []struct {
		name    string
		payload map[string]string
		want    []int
	}{
		// run directly there is no triggering tracker to fall back on
		{"tracker slugs missing", map[string]string{"set_active": "false"}, []int{http.StatusBadRequest}},
		{"old tracker_slug field", map[string]string{"tracker_slug": "one", "set_active": "false"}, []int{http.StatusBadRequest}},
		{"tracker_slug alongside tracker_slugs", map[string]string{"tracker_slugs": "one", "tracker_slug": "one", "set_active": "false"}, []int{http.StatusBadRequest}},
		{"empty tracker list", map[string]string{"tracker_slugs": "", "set_active": "false"}, []int{http.StatusBadRequest}},
		{"empty item in tracker list", map[string]string{"tracker_slugs": "one,,two", "set_active": "false"}, []int{http.StatusBadRequest}},
		{"set_active missing", map[string]string{"tracker_slugs": "one"}, []int{http.StatusBadRequest}},
		{"set_active not a bool", map[string]string{"tracker_slugs": "one", "set_active": "maybe"}, []int{http.StatusBadRequest}},
		{"unknown tracker", map[string]string{"tracker_slugs": "missing", "set_active": "false"}, []int{http.StatusNotFound}},
		// one bad tracker in the list stops the whole action, so the good ones don't change either
		{"unknown tracker in list", map[string]string{"tracker_slugs": "one,missing", "set_active": "false"}, []int{http.StatusNotFound}},
		// another casing names no tracker, as with every other slug
		{"slug in another case", map[string]string{"tracker_slugs": "ONE", "set_active": "false"}, []int{http.StatusNotFound}},
		{"tracker with no linked indexers", map[string]string{"tracker_slugs": "three", "set_active": "false"}, []int{http.StatusBadRequest, http.StatusConflict}},
		{"one tracker in list with no linked indexers", map[string]string{"tracker_slugs": "one,three", "set_active": "false"}, []int{http.StatusBadRequest, http.StatusConflict}},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			e := newTestEnv(t)
			f := setupProwlarr(t, e)
			e.seedTracker("three", true)
			before := e.snapshotTables("prowlarr_indexers")
			rec := e.do(http.MethodPost, "/api/actions/execute", setTrackerActive(c.payload))
			if !slices.Contains(c.want, rec.Code) {
				t.Errorf("status = %d %s, want one of %v", rec.Code, strings.TrimSpace(rec.Body.String()), c.want)
			}
			if calls := f.received(); len(calls) != 0 {
				t.Errorf("prowlarr received %+v, want nothing", calls)
			}
			e.assertTablesUnchanged(before)
		})
	}
}

func prowlarrAutomation(payload map[string]string, trackerSlugs ...string) map[string]any {
	body := automationBody(ratioBelow("1"), trackerSlugs...)
	body["actions"] = []any{setTrackerActive(payload)}
	return body
}

// An automation can switch a tracker's indexers, either the tracker that met the
// conditions (no tracker_slugs, filled in when it runs) or named ones.
func TestSetTrackerActiveAutomationSaves(t *testing.T) {
	cases := []struct {
		name    string
		payload map[string]string
	}{
		{"triggering tracker", map[string]string{"set_active": "false"}},
		{"named tracker", map[string]string{"tracker_slugs": "two", "set_active": "false"}},
		{"several named trackers", map[string]string{"tracker_slugs": "one,two", "set_active": "false"}},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			e := newTestEnv(t)
			setupProwlarr(t, e)
			rec := e.do(http.MethodPost, "/api/automations", prowlarrAutomation(c.payload, "one"))
			if rec.Code != http.StatusCreated {
				t.Errorf("create = %d %s, want 201", rec.Code, strings.TrimSpace(rec.Body.String()))
			}
		})
	}
}

// Saving an automation with a set_tracker_active that could never run is a 400 and
// stores nothing.
func TestSetTrackerActiveAutomationRejected(t *testing.T) {
	cases := []struct {
		name    string
		payload map[string]string
	}{
		{"set_active missing", map[string]string{"tracker_slugs": "one"}},
		{"set_active not a bool", map[string]string{"set_active": "maybe"}},
		{"old tracker_slug field", map[string]string{"tracker_slug": "two", "set_active": "false"}},
		{"empty tracker list", map[string]string{"tracker_slugs": "", "set_active": "false"}},
		{"unknown tracker in list", map[string]string{"tracker_slugs": "two,missing", "set_active": "false"}},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			e := newTestEnv(t)
			setupProwlarr(t, e)
			before := e.snapshotTables(automationTables...)
			rec := e.do(http.MethodPost, "/api/automations", prowlarrAutomation(c.payload, "one"))
			if rec.Code != http.StatusBadRequest {
				t.Errorf("create = %d %s, want 400", rec.Code, strings.TrimSpace(rec.Body.String()))
			}
			e.assertTablesUnchanged(before)
		})
	}
}

// Running a triggering-tracker automation switches that tracker's indexers; an action
// naming trackers switches every named tracker's, in one request, whichever tracker ran it.
func TestSetTrackerActiveAutomationRuns(t *testing.T) {
	cases := []struct {
		name    string
		payload map[string]string
		wantIDs []int64
	}{
		{"triggering tracker", map[string]string{"set_active": "false"}, []int64{1, 2}},
		{"named tracker", map[string]string{"tracker_slugs": "two", "set_active": "false"}, []int64{9}},
		{"several named trackers", map[string]string{"tracker_slugs": "one,two", "set_active": "false"}, []int64{1, 2, 9}},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			e := newTestEnv(t)
			f := setupProwlarr(t, e)
			created := e.createAutomation(prowlarrAutomation(c.payload, "one"))
			rec := e.do(http.MethodPost, autoURL(created.ID)+"/test?tracker_slug=one", nil)
			if rec.Code != http.StatusOK {
				t.Fatalf("test run = %d %s, want 200", rec.Code, strings.TrimSpace(rec.Body.String()))
			}
			calls := f.received()
			if len(calls) != 1 {
				t.Fatalf("prowlarr received %d bulk requests, want 1: %+v", len(calls), calls)
			}
			assertBulk(t, calls[0], c.wantIDs, false)
		})
	}
}

// set_indexer_active and set_sync_profile change every indexer in indexer_ids, in one
// request to Prowlarr.
func TestIndexerActionsChangeEveryListedIndexer(t *testing.T) {
	e := newTestEnv(t)
	f := setupProwlarr(t, e)

	rec := e.do(http.MethodPost, "/api/actions/execute", actionBody("prowlarr", "set_indexer_active", map[string]string{"indexer_ids": "5,6,7", "set_active": "false"}))
	if rec.Code != http.StatusNoContent {
		t.Fatalf("set_indexer_active = %d %s, want 204", rec.Code, strings.TrimSpace(rec.Body.String()))
	}
	rec = e.do(http.MethodPost, "/api/actions/execute", actionBody("prowlarr", "set_sync_profile", map[string]string{"indexer_ids": "5,6", "sync_profile_id": "2"}))
	if rec.Code != http.StatusNoContent {
		t.Fatalf("set_sync_profile = %d %s, want 204", rec.Code, strings.TrimSpace(rec.Body.String()))
	}

	calls := f.received()
	if len(calls) != 2 {
		t.Fatalf("prowlarr received %d bulk requests, want 2: %+v", len(calls), calls)
	}
	assertBulk(t, calls[0], []int64{5, 6, 7}, false)
	if got := slices.Sorted(slices.Values(calls[1].IDs)); !slices.Equal(got, []int64{5, 6}) {
		t.Errorf("sync profile ids = %v, want [5 6]", calls[1].IDs)
	}
	if calls[1].AppProfileID == nil || *calls[1].AppProfileID != 2 {
		t.Errorf("sync profile = %v, want 2", calls[1].AppProfileID)
	}
}

// An indexer action without a usable indexer_ids list is a 400, and Prowlarr is never
// asked to change anything.
func TestIndexerActionsRejected(t *testing.T) {
	cases := []struct {
		name    string
		target  string
		payload map[string]string
	}{
		{"indexer_ids missing", "set_indexer_active", map[string]string{"set_active": "true"}},
		{"old tracker_prowlarr_id field", "set_indexer_active", map[string]string{"tracker_prowlarr_id": "5", "set_active": "true"}},
		{"tracker_prowlarr_id alongside indexer_ids", "set_indexer_active", map[string]string{"indexer_ids": "5", "tracker_prowlarr_id": "5", "set_active": "true"}},
		{"empty list", "set_indexer_active", map[string]string{"indexer_ids": "", "set_active": "true"}},
		{"empty item", "set_indexer_active", map[string]string{"indexer_ids": "5,,6", "set_active": "true"}},
		{"id not a number", "set_indexer_active", map[string]string{"indexer_ids": "5,x", "set_active": "true"}},
		{"sync profile: indexer_ids missing", "set_sync_profile", map[string]string{"sync_profile_id": "2"}},
		{"sync profile: old tracker_prowlarr_id field", "set_sync_profile", map[string]string{"tracker_prowlarr_id": "5", "sync_profile_id": "2"}},
		{"sync profile: id not a number", "set_sync_profile", map[string]string{"indexer_ids": "x", "sync_profile_id": "2"}},
		{"sync profile: sync_profile_id missing", "set_sync_profile", map[string]string{"indexer_ids": "5"}},
		{"sync profile: sync_profile_id empty", "set_sync_profile", map[string]string{"indexer_ids": "5", "sync_profile_id": ""}},
		{"sync profile: sync_profile_id not a number", "set_sync_profile", map[string]string{"indexer_ids": "5", "sync_profile_id": "default"}},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			e := newTestEnv(t)
			f := setupProwlarr(t, e)
			rec := e.do(http.MethodPost, "/api/actions/execute", actionBody("prowlarr", c.target, c.payload))
			if rec.Code != http.StatusBadRequest {
				t.Errorf("status = %d %s, want 400", rec.Code, strings.TrimSpace(rec.Body.String()))
			}
			if calls := f.received(); len(calls) != 0 {
				t.Errorf("prowlarr received %+v, want nothing", calls)
			}
		})
	}
}

// When Prowlarr refuses an action because of what was sent, the caller gets a 400 with
// Prowlarr's reason, not a report that Prowlarr couldn't be reached. Prowlarr failing on
// its own side is still a 502.
func TestIndexerActionRefusedByProwlarr(t *testing.T) {
	cases := []struct {
		name       string
		status     int
		body       string
		wantStatus int
		wantText   string
	}{
		{"validation failure", http.StatusBadRequest, `[{"propertyName":"AppProfileId","errorMessage":"Sync profile 99 does not exist"}]`, http.StatusBadRequest, "Sync profile 99 does not exist"},
		{"error message", http.StatusBadRequest, `{"message":"Indexer 5 is not valid"}`, http.StatusBadRequest, "Indexer 5 is not valid"},
		{"plain text", http.StatusConflict, "indexer is busy", http.StatusBadRequest, "indexer is busy"},
		{"prowlarr failed", http.StatusInternalServerError, `{"message":"database is locked"}`, http.StatusBadGateway, ""},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				w.WriteHeader(c.status)
				fmt.Fprint(w, c.body)
			}))
			t.Cleanup(srv.Close)

			e := newTestEnv(t)
			assertStatus(t, e.do(http.MethodPut, "/api/prowlarr/credentials", map[string]any{"url": srv.URL, "api_key": "key"}), http.StatusNoContent)

			rec := e.do(http.MethodPost, "/api/actions/execute", actionBody("prowlarr", "set_sync_profile", map[string]string{"indexer_ids": "5", "sync_profile_id": "99"}))
			if rec.Code != c.wantStatus {
				t.Errorf("status = %d %s, want %d", rec.Code, strings.TrimSpace(rec.Body.String()), c.wantStatus)
			}
			if !strings.Contains(rec.Body.String(), c.wantText) {
				t.Errorf("body = %q, want it to contain %q", strings.TrimSpace(rec.Body.String()), c.wantText)
			}
		})
	}
}
