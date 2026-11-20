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
	IDs    []int64 `json:"ids"`
	Enable *bool   `json:"enable"`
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

	rec := e.do(http.MethodPost, "/api/actions/execute", setTrackerActive(map[string]string{"tracker_slug": "one", "set_active": "false"}))
	if rec.Code != http.StatusNoContent {
		t.Fatalf("disable all = %d %s, want 204", rec.Code, strings.TrimSpace(rec.Body.String()))
	}
	rec = e.do(http.MethodPost, "/api/actions/execute", setTrackerActive(map[string]string{"tracker_slug": "one", "set_active": "true"}))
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
		{"tracker slug missing", map[string]string{"set_active": "false"}, []int{http.StatusBadRequest}},
		{"set_active missing", map[string]string{"tracker_slug": "one"}, []int{http.StatusBadRequest}},
		{"set_active not a bool", map[string]string{"tracker_slug": "one", "set_active": "maybe"}, []int{http.StatusBadRequest}},
		{"unknown tracker", map[string]string{"tracker_slug": "missing", "set_active": "false"}, []int{http.StatusNotFound}},
		// another casing names no tracker, as with every other slug
		{"slug in another case", map[string]string{"tracker_slug": "ONE", "set_active": "false"}, []int{http.StatusNotFound}},
		{"tracker with no linked indexers", map[string]string{"tracker_slug": "three", "set_active": "false"}, []int{http.StatusBadRequest, http.StatusConflict}},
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
// conditions (no tracker_slug, filled in when it runs) or a named one.
func TestSetTrackerActiveAutomationSaves(t *testing.T) {
	cases := []struct {
		name    string
		payload map[string]string
	}{
		{"triggering tracker", map[string]string{"set_active": "false"}},
		{"named tracker", map[string]string{"tracker_slug": "two", "set_active": "false"}},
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
		{"set_active missing", map[string]string{"tracker_slug": "one"}},
		{"set_active not a bool", map[string]string{"set_active": "maybe"}},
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

// Running a triggering-tracker automation switches that tracker's indexers; a named
// tracker's action switches the named tracker's, whichever tracker ran it.
func TestSetTrackerActiveAutomationRuns(t *testing.T) {
	cases := []struct {
		name    string
		payload map[string]string
		wantIDs []int64
	}{
		{"triggering tracker", map[string]string{"set_active": "false"}, []int64{1, 2}},
		{"named tracker", map[string]string{"tracker_slug": "two", "set_active": "false"}, []int64{9}},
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
