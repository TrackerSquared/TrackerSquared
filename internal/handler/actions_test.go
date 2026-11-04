package handler

import (
	"fmt"
	"github.com/TrackerSquared/TrackerSquared/internal/domain"
	"net/http"
	"strings"
	"testing"
	"time"
)

func actionBody(actionType, target string, payload map[string]string) map[string]any {
	return map[string]any{"action_type": actionType, "action_target": target, "action_payload": payload}
}

func TestSetJoinDateAction(t *testing.T) {
	e := newTestEnv(t)
	tr := e.seedTracker("one", true)
	joined := time.Date(2024, 3, 1, 12, 0, 0, 0, time.UTC)
	for _, key := range []string{fmt.Sprint(tr.ID), "ONE"} {
		rec := e.do(http.MethodPost, "/api/actions/execute", actionBody("tracker", "set_join_date", map[string]string{"tracker_id": key, "join_date": joined.Format(time.RFC3339)}))
		assertStatus(t, rec, http.StatusNoContent)
		if got := e.mustTracker(tr.ID).JoinDate; got == nil || !got.Equal(joined) {
			t.Errorf("tracker %s: join date = %v, want %v", key, got, joined)
		}
		joined = joined.Add(24 * time.Hour)
	}
}

// B56: a request that can't be carried out because of what was sent is a 4xx and changes
// nothing.
func TestExecuteActionRejected(t *testing.T) {
	cases := []struct {
		name string
		body func(trackerID int64) any
		want int
		bug  string
	}{
		{"malformed json", func(int64) any { return `{"action_type":` }, http.StatusBadRequest, ""},
		{"unknown field", func(id int64) any {
			b := actionBody("tracker", "set_join_date", map[string]string{"tracker_id": fmt.Sprint(id), "join_date": "2024-01-01T00:00:00Z"})
			b["when"] = "now"
			return b
		}, http.StatusBadRequest, ""},
		{"join date not a date", func(id int64) any {
			return actionBody("tracker", "set_join_date", map[string]string{"tracker_id": fmt.Sprint(id), "join_date": "last year"})
		}, http.StatusBadRequest, "B56: "},
		{"join date missing", func(id int64) any {
			return actionBody("tracker", "set_join_date", map[string]string{"tracker_id": fmt.Sprint(id)})
		}, http.StatusBadRequest, "B56: "},
		{"tracker id missing", func(int64) any {
			return actionBody("tracker", "set_join_date", map[string]string{"join_date": "2024-01-01T00:00:00Z"})
		}, http.StatusBadRequest, "B56: "},
		{"unknown tracker", func(int64) any {
			return actionBody("tracker", "set_join_date", map[string]string{"tracker_id": "999", "join_date": "2024-01-01T00:00:00Z"})
		}, http.StatusNotFound, ""},
		{"unknown action type", func(int64) any { return actionBody("email", "send", map[string]string{}) }, http.StatusBadRequest, "B56: "},
		{"notification missing title", func(int64) any {
			return actionBody("notification", "send", map[string]string{"type": "info", "message": "m"})
		}, http.StatusBadRequest, "B56: "},
		{"unknown notification target", func(int64) any {
			return actionBody("notification", "shout", map[string]string{"type": "info", "title": "t", "message": "m"})
		}, http.StatusBadRequest, "B56: "},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			e := newTestEnv(t)
			tr := e.seedTracker("one", true)
			before := e.snapshotTables("trackers", "notifications")
			rec := e.do(http.MethodPost, "/api/actions/execute", c.body(tr.ID))
			if rec.Code != c.want {
				t.Errorf("%sstatus = %d, want %d; body: %s", c.bug, rec.Code, c.want, strings.TrimSpace(rec.Body.String()))
			}
			e.assertTablesUnchanged(before)
		})
	}
}

// actionSite is a fake tracker whose definition has one action, "thank", that POSTs to
// /api/thank with the api key.
func (e *testEnv) actionSite(handler http.HandlerFunc) *fakeSite {
	e.t.Helper()
	site := e.newFakeSite("act", handler)
	site.def.Actions = []domain.ActionDef{{
		ID: "thank", Name: "Thank",
		Request: domain.RequestDef{Path: "/api/thank", Method: http.MethodPost, Headers: map[string]string{"X-Api-Key": "{{ .APIKey }}"}},
	}}
	e.addDefinition(site.def)
	return site
}

func TestTrackerDefinedAction(t *testing.T) {
	e := newTestEnv(t)
	site := e.actionSite(respond(http.StatusOK, `{"success":true}`))
	e.seedCreds(domain.Credentials{TrackerID: site.tracker.ID, APIKey: "key"})

	rec := e.do(http.MethodGet, fmt.Sprintf("/api/trackers/%d/actions", site.tracker.ID), nil)
	assertStatus(t, rec, http.StatusOK)
	if list := decodeJSON[[]domain.ActionDef](t, rec); len(list) != 1 || list[0].ID != "thank" {
		t.Errorf("actions = %+v, want [thank]", list)
	}

	rec = e.do(http.MethodPost, "/api/actions/execute", actionBody("tracker", "thank", map[string]string{"tracker_id": fmt.Sprint(site.tracker.ID)}))
	assertStatus(t, rec, http.StatusNoContent)
	if n := site.requests.Load(); n != 1 || site.lastAPIKey.Load() != "key" {
		t.Errorf("upstream requests = %d with key %v, want 1 with the stored key", n, site.lastAPIKey.Load())
	}
}

func TestTrackerDefinedActionFailures(t *testing.T) {
	cases := []struct {
		name      string
		handler   http.HandlerFunc
		noCreds   bool
		target    string
		want      []int
		upstreams int32
		bug       string
	}{
		{"no saved credentials", nil, true, "thank", []int{http.StatusBadRequest}, 0, "B56: "},
		{"action not in definition", nil, false, "wave", []int{http.StatusBadRequest, http.StatusNotFound}, 0, ""},
		{"tracker refuses credentials", respond(http.StatusUnauthorized, `{}`), false, "thank", []int{http.StatusUnprocessableEntity, http.StatusUnauthorized}, 1, ""},
		{"tracker down", respond(http.StatusInternalServerError, `{}`), false, "thank", []int{http.StatusBadGateway}, 1, ""},
		{"tracker rejects the action", respond(http.StatusOK, `{"success":false,"error":"no"}`), false, "thank", []int{http.StatusUnprocessableEntity, http.StatusBadGateway}, 1, "B56: "},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			e := newTestEnv(t)
			site := e.actionSite(c.handler)
			if !c.noCreds {
				e.seedCreds(domain.Credentials{TrackerID: site.tracker.ID, APIKey: "key"})
			}
			rec := e.do(http.MethodPost, "/api/actions/execute", actionBody("tracker", c.target, map[string]string{"tracker_id": fmt.Sprint(site.tracker.ID)}))
			ok := false
			for _, w := range c.want {
				ok = ok || rec.Code == w
			}
			if !ok {
				t.Errorf("%sstatus = %d, want one of %v; body: %s", c.bug, rec.Code, c.want, strings.TrimSpace(rec.Body.String()))
			}
			if n := site.requests.Load(); n != c.upstreams {
				t.Errorf("upstream requests = %d, want %d", n, c.upstreams)
			}
		})
	}
}

func TestListActionsUnknownTracker(t *testing.T) {
	e := newTestEnv(t)
	if rec := e.do(http.MethodGet, "/api/trackers/999/actions", nil); rec.Code != http.StatusNotFound {
		t.Errorf("status = %d, want 404", rec.Code)
	}
}
