package app

import (
	"encoding/json"
	"fmt"
	"github.com/TrackerSquared/TrackerSquared/internal/domain"
	"maps"
	"net/http"
	"reflect"
	"slices"
	"strings"
	"testing"
	"time"
)

var automationTables = []string{"automations", "automations_trackers", "scheduled_jobs"}

func autoURL(id int64) string { return fmt.Sprintf("/api/automations/%d", id) }

func sendAction() map[string]any {
	return map[string]any{"action_type": "notification", "action_target": "send", "action_payload": map[string]string{"type": "info", "title": "t", "message": "m"}}
}

func ratioBelow(amount string) map[string]any {
	return map[string]any{"operator": "<", "metric": "ratio", "amount": amount}
}

func automationBody(trigger map[string]any, trackerSlugs ...string) map[string]any {
	body := map[string]any{"name": "auto", "is_enabled": true, "cooldown_seconds": 3600, "trigger": trigger, "actions": []any{sendAction()}}
	if trackerSlugs != nil {
		body["tracker_slugs"] = trackerSlugs
	}
	return body
}

// automationJSON is the automation shape the API returns (and the frontend reads): the
// stored automation with its id, trigger in request format, and tracker links.
type automationJSON struct {
	ID              int64                       `json:"id"`
	Name            string                      `json:"name"`
	IsEnabled       bool                        `json:"is_enabled"`
	CooldownSeconds int                         `json:"cooldown_seconds"`
	Trigger         domain.Trigger              `json:"trigger"`
	Actions         []domain.Action             `json:"actions"`
	Trackers        []domain.TrackerAutomations `json:"trackers"`
}

func (e *testEnv) createAutomation(body map[string]any) automationJSON {
	e.t.Helper()
	rec := e.do(http.MethodPost, "/api/automations", body)
	assertStatus(e.t, rec, http.StatusCreated)
	created := decodeJSON[automationJSON](e.t, rec)
	if created.ID == 0 {
		e.t.Fatalf("B49: created automation has no id; body: %s", rec.Body.String())
	}
	return created
}

func (e *testEnv) getAutomation(id int64) automationJSON {
	e.t.Helper()
	rec := e.do(http.MethodGet, autoURL(id), nil)
	assertStatus(e.t, rec, http.StatusOK)
	return decodeJSON[automationJSON](e.t, rec)
}

func linkedTrackers(a automationJSON) []string {
	ids := []string{}
	for _, t := range a.Trackers {
		ids = append(ids, t.TrackerSlug)
	}
	slices.Sort(ids)
	return ids
}

func (e *testEnv) automationJobs() []*domain.Job {
	e.t.Helper()
	jobs, err := e.jobsRepo.GetJobs(e.ctx)
	if err != nil {
		e.t.Fatalf("GetJobs: %v", err)
	}
	var out []*domain.Job
	for _, j := range jobs {
		if j.Category == domain.AutomationJob {
			out = append(out, j)
		}
	}
	return out
}

func TestCreateAutomation(t *testing.T) {
	e := newTestEnv(t)
	t1, t2 := e.seedTracker("one", true), e.seedTracker("two", true)
	created := e.createAutomation(automationBody(ratioBelow("1"), t1.Slug, t2.Slug))
	if created.ID == 0 {
		t.Fatalf("created automation has no id: %+v", created)
	}

	got := e.getAutomation(created.ID)
	if got.Name != "auto" || !got.IsEnabled || got.CooldownSeconds != 3600 || got.Trigger.Metric != domain.Ratio || len(got.Actions) != 1 {
		t.Errorf("GET = %+v, want what was posted", got)
	}
	if ids := linkedTrackers(got); !slices.Equal(ids, []string{t1.Slug, t2.Slug}) {
		t.Errorf("linked trackers = %v, want [%s %s]", ids, t1.Slug, t2.Slug)
	}
	for _, tr := range []*domain.Tracker{t1, t2} {
		rec := e.do(http.MethodGet, fmt.Sprintf("/api/trackers/%s/automations", tr.Slug), nil)
		assertStatus(t, rec, http.StatusOK)
		if list := decodeJSON[[]automationJSON](t, rec); len(list) != 1 || list[0].ID != created.ID {
			t.Errorf("tracker %s automations = %+v, want just %d", tr.Slug, list, created.ID)
		}
	}
	if jobs := e.automationJobs(); len(jobs) != 0 {
		t.Errorf("a data-driven automation scheduled %d jobs, want 0", len(jobs))
	}
}

// Empty AND/OR is a valid "always" trigger.
func TestCreateAutomationEmptyGroupIsValid(t *testing.T) {
	for _, op := range []string{"AND", "OR"} {
		t.Run(op, func(t *testing.T) {
			e := newTestEnv(t)
			tr := e.seedTracker("one", true)
			e.createAutomation(automationBody(map[string]any{"operator": op, "triggers": []any{}}, tr.Slug))
		})
	}
}

// Anything that can't become a working automation is rejected and leaves nothing behind.
func TestCreateAutomationRejected(t *testing.T) {
	future := time.Now().UTC().Add(time.Hour).Format(time.RFC3339)
	cases := []struct {
		name string
		body func(trackerSlug string) any
		bug  string
	}{
		{"malformed json", func(string) any { return `{"name":` }, ""},
		{"unknown field", func(slug string) any { b := automationBody(ratioBelow("1"), slug); b["colour"] = "red"; return b }, ""},
		{"no tracker_slugs", func(string) any { return automationBody(ratioBelow("1")) }, "B16: "},
		{"empty tracker_slugs", func(string) any { return automationBody(ratioBelow("1"), []string{}...) }, "B16: "},
		{"unknown tracker", func(slug string) any { return automationBody(ratioBelow("1"), slug, "missing") }, "B16: "},
		{"server-set id", func(slug string) any { b := automationBody(ratioBelow("1"), slug); b["id"] = 42; return b }, "B15: "},
		{"server-set trackers", func(slug string) any {
			b := automationBody(ratioBelow("1"), slug)
			b["trackers"] = []any{map[string]any{"tracker_slug": slug}}
			return b
		}, "B15: "},
		{"unknown operator", func(slug string) any {
			return automationBody(map[string]any{"operator": "~=", "metric": "ratio", "amount": "1"}, slug)
		}, "B30: "},
		{"unknown metric", func(slug string) any {
			return automationBody(map[string]any{"operator": "<", "metric": "karma", "amount": "1"}, slug)
		}, "B30: "},
		{"comparison without amount", func(slug string) any {
			return automationBody(map[string]any{"operator": "<", "metric": "ratio"}, slug)
		}, "B30: "},
		{"non-numeric amount", func(slug string) any { return automationBody(ratioBelow("lots"), slug) }, "B30: "},
		{"NOT with two children", func(slug string) any {
			return automationBody(map[string]any{"operator": "NOT", "triggers": []any{ratioBelow("1"), ratioBelow("2")}}, slug)
		}, "B30: "},
		{"invalid child inside AND", func(slug string) any {
			return automationBody(map[string]any{"operator": "AND", "triggers": []any{ratioBelow("1"), ratioBelow("lots")}}, slug)
		}, "B30: "},
		{"change without child", func(slug string) any {
			return automationBody(map[string]any{"operator": "change", "amount": "1d"}, slug)
		}, "B30: "},
		{"change with bad duration", func(slug string) any {
			return automationBody(map[string]any{"operator": "change", "amount": "soon", "triggers": []any{ratioBelow("1")}}, slug)
		}, "B30: "},
		{"change with empty amount", func(slug string) any {
			return automationBody(map[string]any{"operator": "change", "amount": "", "triggers": []any{ratioBelow("1")}}, slug)
		}, ""},
		{"nested change with empty amount", func(slug string) any {
			return automationBody(map[string]any{"operator": "AND", "triggers": []any{map[string]any{"operator": "change", "amount": "", "triggers": []any{ratioBelow("1")}}}}, slug)
		}, ""},
		{"trigger_time with bad date", func(slug string) any {
			return automationBody(map[string]any{"operator": ">=", "metric": "trigger_time", "amount": "tomorrow"}, slug)
		}, "B30: "},
		{"trigger_time as a change", func(slug string) any {
			return automationBody(map[string]any{"operator": "change", "amount": "1d", "triggers": []any{map[string]any{"operator": ">=", "metric": "trigger_time", "amount": future}}}, slug)
		}, "B30: "},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			e := newTestEnv(t)
			tr := e.seedTracker("one", true)
			before := e.snapshotTables(automationTables...)
			rec := e.do(http.MethodPost, "/api/automations", c.body(tr.Slug))
			if rec.Code != http.StatusBadRequest && (c.name != "unknown tracker" || rec.Code != http.StatusNotFound) {
				t.Errorf("%sstatus = %d, want 400; body: %s", c.bug, rec.Code, strings.TrimSpace(rec.Body.String()))
			}
			e.assertTablesUnchanged(before)
		})
	}
}

// PATCH changes only what it's given.
func TestPatchAutomation(t *testing.T) {
	e := newTestEnv(t)
	tr := e.seedTracker("one", true)
	created := e.createAutomation(automationBody(ratioBelow("1"), tr.Slug))

	assertStatus(t, e.do(http.MethodPatch, autoURL(created.ID), map[string]any{"name": "renamed"}), http.StatusNoContent)
	got := e.getAutomation(created.ID)
	if got.Name != "renamed" || !got.IsEnabled || got.CooldownSeconds != 3600 || got.Trigger.Metric != domain.Ratio || len(got.Actions) != 1 {
		t.Errorf("after renaming: %+v, want only the name changed", got)
	}
	if ids := linkedTrackers(got); !slices.Equal(ids, []string{tr.Slug}) {
		t.Errorf("linked trackers = %v, want [%s]", ids, tr.Slug)
	}

	assertStatus(t, e.do(http.MethodPatch, autoURL(created.ID), map[string]any{"is_enabled": false, "cooldown_seconds": 60}), http.StatusNoContent)
	if got := e.getAutomation(created.ID); got.IsEnabled || got.CooldownSeconds != 60 || got.Name != "renamed" {
		t.Errorf("after disabling: %+v", got)
	}
}

// B30: an invalid trigger is rejected on PATCH too, and the automation keeps its old one.
func TestPatchAutomationRejectsInvalidTrigger(t *testing.T) {
	triggers := map[string]map[string]any{
		"unknown operator":         {"operator": "~=", "metric": "ratio", "amount": "1"},
		"unknown metric":           {"operator": "<", "metric": "karma", "amount": "1"},
		"non-numeric amount":       ratioBelow("lots"),
		"NOT with two values":      {"operator": "NOT", "triggers": []any{ratioBelow("1"), ratioBelow("2")}},
		"change with empty amount": {"operator": "change", "amount": "", "triggers": []any{ratioBelow("1")}},
	}
	for name, trigger := range triggers {
		t.Run(name, func(t *testing.T) {
			e := newTestEnv(t)
			tr := e.seedTracker("one", true)
			created := e.createAutomation(automationBody(ratioBelow("1"), tr.Slug))
			before := e.snapshotTables(automationTables...)
			rec := e.do(http.MethodPatch, autoURL(created.ID), map[string]any{"trigger": trigger})
			if rec.Code != http.StatusBadRequest {
				t.Errorf("B30: status = %d, want 400", rec.Code)
			}
			e.assertTablesUnchanged(before)
		})
	}
}

// A trigger_time automation has exactly one job at its time, and PATCH moves it.
func TestTriggerTimeAutomationJob(t *testing.T) {
	e := newTestEnv(t)
	tr := e.seedTracker("one", true)
	first := time.Now().UTC().Add(time.Hour).Truncate(time.Second)
	second := first.Add(24 * time.Hour)
	timeTrigger := func(at time.Time) map[string]any {
		return map[string]any{"operator": ">=", "metric": "trigger_time", "amount": at.Format(time.RFC3339)}
	}
	created := e.createAutomation(automationBody(timeTrigger(first), tr.Slug))

	check := func(when string, want time.Time) {
		t.Helper()
		jobs := e.automationJobs()
		if len(jobs) != 1 || !jobs[0].NextRun.Equal(want) || jobs[0].Payload["automation_id"] != fmt.Sprint(created.ID) || jobs[0].CooldownSeconds != -1 {
			t.Errorf("%s: automation jobs = %+v, want one one-shot job for %d at %v", when, jobs, created.ID, want)
		}
	}
	check("after create", first)

	assertStatus(t, e.do(http.MethodPatch, autoURL(created.ID), map[string]any{"trigger": timeTrigger(second)}), http.StatusNoContent)
	check("after moving the time", second)

	assertStatus(t, e.do(http.MethodPatch, autoURL(created.ID), map[string]any{"name": "still timed"}), http.StatusNoContent)
	check("after renaming", second)

	assertStatus(t, e.do(http.MethodPatch, autoURL(created.ID), map[string]any{"is_enabled": false}), http.StatusNoContent)
	if jobs := e.automationJobs(); len(jobs) != 0 {
		t.Errorf("after disabling: %d automation jobs, want 0", len(jobs))
	}
}

func TestDeleteAutomation(t *testing.T) {
	e := newTestEnv(t)
	tr := e.seedTracker("one", true)
	at := time.Now().UTC().Add(time.Hour).Format(time.RFC3339)
	created := e.createAutomation(automationBody(map[string]any{"operator": ">=", "metric": "trigger_time", "amount": at}, tr.Slug))
	other := e.createAutomation(automationBody(ratioBelow("1"), tr.Slug))

	assertStatus(t, e.do(http.MethodDelete, autoURL(created.ID), nil), http.StatusNoContent)
	if n := e.rowCount("automations", "id = ?", created.ID); n != 0 {
		t.Errorf("automation still stored")
	}
	if n := e.rowCount("automations_trackers", "automation_id = ?", created.ID); n != 0 {
		t.Errorf("%d tracker links left behind", n)
	}
	if jobs := e.automationJobs(); len(jobs) != 0 {
		t.Errorf("%d automation jobs left behind", len(jobs))
	}
	if got := e.getAutomation(other.ID); got.ID != other.ID || len(got.Trackers) != 1 {
		t.Errorf("other automation = %+v, want untouched", got)
	}
}

// B47: an automation that doesn't exist is a 404 on every route, and nothing changes.
func TestUnknownAutomationIsNotFound(t *testing.T) {
	e := newTestEnv(t)
	tr := e.seedTracker("one", true)
	e.createAutomation(automationBody(ratioBelow("1"), tr.Slug))
	routes := []struct {
		method, path string
		body         any
	}{
		{http.MethodGet, autoURL(999), nil},
		{http.MethodPatch, autoURL(999), map[string]any{"name": "x"}},
		{http.MethodDelete, autoURL(999), nil},
		{http.MethodPost, autoURL(999) + "/test", nil},
		{http.MethodPost, autoURL(999) + "/trackers", map[string]any{"tracker_slugs": []string{tr.Slug}}},
		{http.MethodPut, autoURL(999) + "/trackers", map[string]any{"tracker_slugs": []string{tr.Slug}}},
		{http.MethodDelete, autoURL(999) + fmt.Sprintf("/trackers/%s", tr.Slug), nil},
	}
	for _, r := range routes {
		t.Run(r.method+" "+r.path, func(t *testing.T) {
			before := e.snapshotTables(automationTables...)
			rec := e.do(r.method, r.path, r.body)
			if rec.Code != http.StatusNotFound {
				t.Errorf("B47: status = %d, want 404", rec.Code)
			}
			e.assertTablesUnchanged(before)
		})
	}
	t.Run("non-numeric id", func(t *testing.T) {
		rec := e.do(http.MethodGet, "/api/automations/abc", nil)
		if rec.Code != http.StatusBadRequest && rec.Code != http.StatusNotFound {
			t.Errorf("B47: status = %d, want 400 or 404", rec.Code)
		}
	})
}

func TestAutomationTrackerLinks(t *testing.T) {
	e := newTestEnv(t)
	t1, t2, t3 := e.seedTracker("one", true), e.seedTracker("two", true), e.seedTracker("three", true)
	created := e.createAutomation(automationBody(ratioBelow("1"), t1.Slug))
	links := func() []string { return linkedTrackers(e.getAutomation(created.ID)) }

	assertStatus(t, e.do(http.MethodPost, autoURL(created.ID)+"/trackers", map[string]any{"tracker_slugs": []string{t2.Slug}}), http.StatusNoContent)
	if got := links(); !slices.Equal(got, []string{t1.Slug, t2.Slug}) {
		t.Errorf("after adding: links = %v, want [%s %s]", got, t1.Slug, t2.Slug)
	}

	assertStatus(t, e.do(http.MethodPut, autoURL(created.ID)+"/trackers", map[string]any{"tracker_slugs": []string{t3.Slug}}), http.StatusNoContent)
	if got := links(); !slices.Equal(got, []string{t3.Slug}) {
		t.Errorf("after replacing: links = %v, want [%s]", got, t3.Slug)
	}

	rec := e.do(http.MethodDelete, autoURL(created.ID)+fmt.Sprintf("/trackers/%s", t3.Slug), nil)
	if rec.Code < 200 || rec.Code > 299 {
		t.Errorf("unlink status = %d, want 2xx", rec.Code)
	}
	if got := links(); len(got) != 0 {
		t.Errorf("after unlinking: links = %v, want none", got)
	}
}

// B16: replacing or adding links with one unknown tracker slug changes nothing.
func TestAutomationLinksWithUnknownTrackerChangeNothing(t *testing.T) {
	for _, method := range []string{http.MethodPost, http.MethodPut} {
		t.Run(method, func(t *testing.T) {
			e := newTestEnv(t)
			t1, t2 := e.seedTracker("one", true), e.seedTracker("two", true)
			created := e.createAutomation(automationBody(ratioBelow("1"), t1.Slug))
			before := e.snapshotTables(automationTables...)
			rec := e.do(method, autoURL(created.ID)+"/trackers", map[string]any{"tracker_slugs": []string{t2.Slug, "missing"}})
			if rec.Code != http.StatusBadRequest && rec.Code != http.StatusNotFound {
				t.Errorf("B16: status = %d, want 400 or 404", rec.Code)
			}
			e.assertTablesUnchanged(before)
		})
	}
}

// The test endpoint runs the actions right away.
func TestTestAutomationRunsActions(t *testing.T) {
	e := newTestEnv(t)
	tr := e.seedTracker("one", true)
	created := e.createAutomation(automationBody(ratioBelow("1"), tr.Slug))
	rec := e.do(http.MethodPost, autoURL(created.ID)+fmt.Sprintf("/test?tracker_slug=%s", tr.Slug), nil)
	if rec.Code < 200 || rec.Code > 299 {
		t.Fatalf("status = %d, want 2xx; body: %s", rec.Code, rec.Body.String())
	}
	if n := e.rowCount("notifications", "title = ?", "t"); n != 1 {
		t.Errorf("notifications from the action = %d, want 1", n)
	}
	if got := e.getAutomation(created.ID); len(got.Actions) != 1 || len(got.Actions[0].Payload) != 3 {
		t.Errorf("stored actions after test = %+v, want unchanged", got.Actions)
	}
}

// B48: replacing the links keeps the cooldown of a tracker that stays linked; otherwise a
// PUT would let an automation fire again straight away.
func TestReplaceAutomationLinksKeepsLastTriggered(t *testing.T) {
	e := newTestEnv(t)
	t1, t2 := e.seedTracker("one", true), e.seedTracker("two", true)
	created := e.createAutomation(automationBody(ratioBelow("1"), t1.Slug))
	fired := time.Now().UTC().Add(-time.Minute).Truncate(time.Second)
	if _, err := e.db.Exec(`UPDATE automations_trackers SET last_triggered = ? WHERE automation_id = ?`, fired.Format(time.DateTime), created.ID); err != nil {
		t.Fatalf("set last_triggered: %v", err)
	}

	assertStatus(t, e.do(http.MethodPut, autoURL(created.ID)+"/trackers", map[string]any{"tracker_slugs": []string{t1.Slug, t2.Slug}}), http.StatusNoContent)
	for _, link := range e.getAutomation(created.ID).Trackers {
		want := time.Time{}
		if link.TrackerSlug == t1.Slug {
			want = fired
		}
		if !link.LastTriggered.Equal(want) {
			t.Errorf("B48: tracker %s last_triggered = %v, want %v", link.TrackerSlug, link.LastTriggered, want)
		}
	}
}

// The trigger comes back from the API in the shape it was sent, whatever its nesting.
func TestAutomationTriggerRoundTripsThroughAPI(t *testing.T) {
	at := time.Now().UTC().Add(time.Hour).Truncate(time.Second).Format(time.RFC3339)
	triggers := map[string]map[string]any{
		"comparison": ratioBelow("1.5"),
		"TRUE":       {"operator": "TRUE"},
		"nested logic": {"operator": "AND", "triggers": []any{
			map[string]any{"operator": "OR", "triggers": []any{ratioBelow("1"), map[string]any{"operator": ">", "metric": "tokens", "amount": "3"}}},
			map[string]any{"operator": "NOT", "triggers": []any{map[string]any{"operator": ">=", "metric": "buffer", "amount": "1073741824"}}},
		}},
		"change":         {"operator": "change", "amount": "1d", "triggers": []any{map[string]any{"operator": ">=", "metric": "bonus_points", "amount": "100"}}},
		"change over 1m": {"operator": "change", "amount": "1m", "triggers": []any{map[string]any{"operator": ">", "metric": "tokens", "amount": "3"}}},
		"nested change over 1m": {"operator": "AND", "triggers": []any{
			map[string]any{"operator": "change", "amount": "1m", "triggers": []any{map[string]any{"operator": "AND", "triggers": []any{map[string]any{"operator": ">", "metric": "tokens", "amount": "3"}}}}},
		}},
		"trigger_time": {"operator": ">=", "metric": "trigger_time", "amount": at},
	}
	for name, trigger := range triggers {
		t.Run(name, func(t *testing.T) {
			e := newTestEnv(t)
			tr := e.seedTracker("one", true)
			created := e.createAutomation(automationBody(trigger, tr.Slug))
			want, _ := json.Marshal(trigger)
			for _, got := range []automationJSON{created, e.getAutomation(created.ID)} {
				if js, _ := json.Marshal(got.Trigger); !jsonEqual(t, js, want) {
					t.Errorf("trigger = %s, want %s", js, want)
				}
			}
		})
	}
}

func jsonEqual(t *testing.T, a, b []byte) bool {
	t.Helper()
	var x, y any
	if err := json.Unmarshal(a, &x); err != nil {
		t.Fatalf("unmarshal %s: %v", a, err)
	}
	if err := json.Unmarshal(b, &y); err != nil {
		t.Fatalf("unmarshal %s: %v", b, err)
	}
	return reflect.DeepEqual(x, y)
}

// B51: an action that couldn't run is rejected when the automation is created or patched,
// not when it first fires.
func TestAutomationRejectsInvalidActions(t *testing.T) {
	actions := map[string]map[string]any{
		"unknown type":           {"action_type": "email", "action_target": "send", "action_payload": map[string]string{"type": "info", "title": "t", "message": "m"}},
		"unknown target":         {"action_type": "notification", "action_target": "shout", "action_payload": map[string]string{"type": "info", "title": "t", "message": "m"}},
		"target of another type": {"action_type": "notification", "action_target": "delete_automation", "action_payload": map[string]string{}},
		"send without title":     {"action_type": "notification", "action_target": "send", "action_payload": map[string]string{"type": "info", "message": "m"}},
		"send without payload":   {"action_type": "notification", "action_target": "send"},
		"join date not a date":   {"action_type": "tracker", "action_target": "set_join_date", "action_payload": map[string]string{"join_date": "last year"}},
	}
	for name, action := range actions {
		t.Run(name, func(t *testing.T) {
			e := newTestEnv(t)
			tr := e.seedTracker("one", true)
			created := e.createAutomation(automationBody(ratioBelow("1"), tr.Slug))
			before := e.snapshotTables(automationTables...)

			body := automationBody(ratioBelow("1"), tr.Slug)
			body["actions"] = []any{sendAction(), action}
			if rec := e.do(http.MethodPost, "/api/automations", body); rec.Code != http.StatusBadRequest {
				t.Errorf("B51: POST status = %d, want 400", rec.Code)
			}
			if rec := e.do(http.MethodPatch, autoURL(created.ID), map[string]any{"actions": []any{action}}); rec.Code != http.StatusBadRequest {
				t.Errorf("B51: PATCH status = %d, want 400", rec.Code)
			}
			e.assertTablesUnchanged(before)
		})
	}
}

// A 1m change (the frontend's "Previous sync") is a valid trigger on PATCH, and the
// automation then lists and loads like any other.
func TestPatchAutomationToChangeOverOneMinute(t *testing.T) {
	e := newTestEnv(t)
	tr := e.seedTracker("one", true)
	created := e.createAutomation(automationBody(ratioBelow("1"), tr.Slug))
	trigger := map[string]any{"operator": "change", "amount": "1m", "triggers": []any{map[string]any{"operator": ">", "metric": "tokens", "amount": "3"}}}

	assertStatus(t, e.do(http.MethodPatch, autoURL(created.ID), map[string]any{"trigger": trigger}), http.StatusNoContent)
	want, _ := json.Marshal(trigger)
	if js, _ := json.Marshal(e.getAutomation(created.ID).Trigger); !jsonEqual(t, js, want) {
		t.Errorf("trigger = %s, want %s", js, want)
	}
	for _, url := range []string{"/api/automations", fmt.Sprintf("/api/trackers/%s/automations", tr.Slug)} {
		rec := e.do(http.MethodGet, url, nil)
		assertStatus(t, rec, http.StatusOK)
		if list := decodeJSON[[]automationJSON](t, rec); len(list) != 1 || list[0].ID != created.ID {
			t.Errorf("GET %s = %+v, want just %d", url, list, created.ID)
		}
	}
}

// GET /api/automations lists every automation in the same shape as GET /api/automations/{id}:
// with its id, trigger and tracker links, so the frontend can open and edit each one.
func TestListAutomations(t *testing.T) {
	e := newTestEnv(t)
	t1, t2 := e.seedTracker("one", true), e.seedTracker("two", true)
	a1 := e.createAutomation(automationBody(ratioBelow("1"), t1.Slug))
	a2 := e.createAutomation(automationBody(map[string]any{"operator": "change", "amount": "1d", "triggers": []any{ratioBelow("2")}}, t1.Slug, t2.Slug))

	rec := e.do(http.MethodGet, "/api/automations", nil)
	assertStatus(t, rec, http.StatusOK)
	list := decodeJSON[[]automationJSON](t, rec)
	if len(list) != 2 {
		t.Fatalf("listed %d automations, want 2: %s", len(list), rec.Body.String())
	}
	byID := map[int64]automationJSON{}
	for _, a := range list {
		byID[a.ID] = a
	}
	for _, want := range []automationJSON{a1, a2} {
		got, ok := byID[want.ID]
		if !ok {
			t.Errorf("automation %d missing from list (ids listed: %v)", want.ID, slices.Collect(maps.Keys(byID)))
			continue
		}
		single := e.getAutomation(want.ID)
		gotJS, _ := json.Marshal(got)
		singleJS, _ := json.Marshal(single)
		if !jsonEqual(t, gotJS, singleJS) {
			t.Errorf("listed automation %d = %s, want the same as GET by id: %s", want.ID, gotJS, singleJS)
		}
	}
	if ids := linkedTrackers(byID[a2.ID]); !slices.Equal(ids, []string{t1.Slug, t2.Slug}) {
		t.Errorf("listed automation %d trackers = %v, want [%s %s]", a2.ID, ids, t1.Slug, t2.Slug)
	}
}

func TestListAutomationsEmpty(t *testing.T) {
	e := newTestEnv(t)
	rec := e.do(http.MethodGet, "/api/automations", nil)
	assertStatus(t, rec, http.StatusOK)
	if body := strings.TrimSpace(rec.Body.String()); body != "[]" {
		t.Errorf("body = %s, want []", body)
	}
}
