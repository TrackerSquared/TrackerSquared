package app

import (
	"encoding/json"
	"net/http"
	"reflect"
	"strings"
	"testing"

	"github.com/TrackerSquared/TrackerSquared/internal/domain"
)

// Automations can react to tracker events: event_started / event_ended per kind, and the
// event_active (per kind) and has_freeleech conditions. Over HTTP, an automation that fires
// sends its notification, so fired automations are counted by notifications titled "t".

func startedNode(kind string) map[string]any {
	return map[string]any{"operator": "event_started", "kind": kind}
}

func endedNode(kind string) map[string]any {
	return map[string]any{"operator": "event_ended", "kind": kind}
}

// createEventAutomation links an automation with no cooldown to the tracker, so every firing counts.
func (e *testEnv) createEventAutomation(trackerSlug string, trigger map[string]any) automationJSON {
	e.t.Helper()
	body := automationBody(trigger, trackerSlug)
	body["cooldown_seconds"] = 0
	return e.createAutomation(body)
}

func (e *testEnv) automationsFired() int {
	e.t.Helper()
	return e.rowCount("notifications", "title = ?", "t")
}

// New node shapes are accepted, read back as posted, and schedule no job: they're evaluated
// on data, timed and event runs, never on a timer of their own.
func TestCreateTrackerEventAutomation(t *testing.T) {
	triggers := map[string]map[string]any{
		"event_started":        startedNode("freeleech"),
		"event_ended personal": endedNode("personal_freeleech"),
		"event_active":         {"operator": "event_active", "kind": "freeleech"},
		"event_started any":    startedNode("any"),
		"event_active any":     {"operator": "event_active", "kind": "any"},
		"has_freeleech":        {"operator": "has_freeleech"},
		"NOT has_freeleech":    {"operator": "NOT", "triggers": []any{map[string]any{"operator": "has_freeleech"}}},
		"started AND ratio":    {"operator": "AND", "triggers": []any{startedNode("freeleech"), ratioBelow("1")}},
	}
	for name, trigger := range triggers {
		t.Run(name, func(t *testing.T) {
			e := newTestEnv(t)
			tr := e.seedTracker("one", true)
			created := e.createAutomation(automationBody(trigger, tr.Slug))

			rec := e.do(http.MethodGet, autoURL(created.ID), nil)
			assertStatus(t, rec, http.StatusOK)
			got := decodeJSON[map[string]any](t, rec)["trigger"]
			var want any
			posted, _ := json.Marshal(trigger)
			if err := json.Unmarshal(posted, &want); err != nil {
				t.Fatalf("unmarshal: %v", err)
			}
			if !reflect.DeepEqual(got, want) {
				t.Errorf("GET trigger = %v, want %v", got, want)
			}
			if jobs := e.automationJobs(); len(jobs) != 0 {
				t.Errorf("%d automation jobs, want 0", len(jobs))
			}
		})
	}
}

// Shapes the new nodes can't take are refused with a 400 and leave nothing behind.
func TestCreateTrackerEventAutomationRejected(t *testing.T) {
	triggers := map[string]map[string]any{
		"started without kind":        {"operator": "event_started"},
		"started with unknown kind":   {"operator": "event_started", "kind": "double_upload"},
		"active without kind":         {"operator": "event_active"},
		"started with an amount":      {"operator": "event_started", "kind": "freeleech", "amount": "1"},
		"has_freeleech with kind":     {"operator": "has_freeleech", "kind": "freeleech"},
		"has_freeleech with kind any": {"operator": "has_freeleech", "kind": "any"},
		"kind on a comparison":        {"operator": "<", "metric": "ratio", "amount": "1", "kind": "freeleech"},
		"NOT of started":              {"operator": "NOT", "triggers": []any{startedNode("freeleech")}},
		"change of has_freeleech":     {"operator": "change", "amount": "1d", "triggers": []any{map[string]any{"operator": "has_freeleech"}}},
		"change of ended":             {"operator": "change", "amount": "1d", "triggers": []any{endedNode("freeleech")}},
	}
	for name, trigger := range triggers {
		t.Run(name, func(t *testing.T) {
			e := newTestEnv(t)
			tr := e.seedTracker("one", true)
			before := e.snapshotTables(automationTables...)
			rec := e.do(http.MethodPost, "/api/automations", automationBody(trigger, tr.Slug))
			if rec.Code != http.StatusBadRequest {
				t.Errorf("POST status = %d, want 400; body: %s", rec.Code, strings.TrimSpace(rec.Body.String()))
			}
			e.assertTablesUnchanged(before)

			created := e.createAutomation(automationBody(ratioBelow("1"), tr.Slug))
			before = e.snapshotTables(automationTables...)
			rec = e.do(http.MethodPatch, autoURL(created.ID), map[string]any{"trigger": trigger})
			if rec.Code != http.StatusBadRequest {
				t.Errorf("PATCH status = %d, want 400; body: %s", rec.Code, strings.TrimSpace(rec.Body.String()))
			}
			e.assertTablesUnchanged(before)
		})
	}
}

// The trigger_events query parameter decides whether a manual write runs automations.
func TestTrackerEventWritesHonourTriggerEvents(t *testing.T) {
	e := newTestEnv(t)
	e.seedTracker("abc", true)
	e.createEventAutomation("abc", startedNode("freeleech"))
	e.createEventAutomation("abc", endedNode("freeleech"))

	rec := e.do(http.MethodPost, trackerEventsURL("abc")+"?trigger_events=false", eventBody("freeleech", -1, 24))
	assertStatus(t, rec, http.StatusCreated)
	quiet := decodeJSON[domain.TrackerEvent](t, rec)
	assertStatus(t, e.do(http.MethodPut, trackerEventURL(quiet.ID)+"?trigger_events=false", eventBody("freeleech", -1, 0)), http.StatusOK)
	if n := e.automationsFired(); n != 0 {
		t.Fatalf("%d automations fired with trigger_events=false, want 0", n)
	}

	rec = e.do(http.MethodPost, trackerEventsURL("abc")+"?trigger_events=true", eventBody("freeleech", 0, 24))
	assertStatus(t, rec, http.StatusCreated)
	loud := decodeJSON[domain.TrackerEvent](t, rec)
	if n := e.automationsFired(); n != 1 {
		t.Errorf("%d automations fired after a create with trigger_events=true, want 1 (started)", n)
	}
	assertStatus(t, e.do(http.MethodDelete, trackerEventURL(loud.ID)+"?trigger_events=true", nil), http.StatusNoContent)
	if n := e.automationsFired(); n != 2 {
		t.Errorf("%d automations fired after deleting the running event, want 2 (started, ended)", n)
	}
}

// An event created by ingestion fires started once. Later observations of the same freeleech,
// whether the same end, a later one or "none", fire nothing more.
func TestIngestFiresStartedOnce(t *testing.T) {
	e := newIngestEnv(t)
	e.createEventAutomation(e.tracker.Slug, startedNode("freeleech"))
	e.createEventAutomation(e.tracker.Slug, endedNode("freeleech"))

	assertStatus(t, e.ingestEvents(-3, map[string]any{"freeleech": activeUntil(24)}), http.StatusNoContent)
	if n := e.automationsFired(); n != 1 {
		t.Fatalf("%d automations fired after the first sighting, want 1 (started)", n)
	}
	assertStatus(t, e.ingestEvents(-2, map[string]any{"freeleech": activeUntil(24)}), http.StatusNoContent)
	assertStatus(t, e.ingestEvents(-1, map[string]any{"freeleech": activeUntil(36)}), http.StatusNoContent)
	assertStatus(t, e.ingestEvents(0, map[string]any{"freeleech": noneSeen}), http.StatusNoContent)
	if n := e.automationsFired(); n != 1 {
		t.Errorf("%d automations fired after repeats, an extension and \"none\", want still 1", n)
	}
}

// A sighting that merges into a scheduled event starts it, and fires started once.
func TestIngestMergeStartsScheduledEvent(t *testing.T) {
	e := newIngestEnv(t)
	e.createEventAutomation(e.tracker.Slug, startedNode("freeleech"))
	e.createEvent(e.tracker.Slug, eventBody("freeleech", 1, 24))

	assertStatus(t, e.ingestEvents(0, map[string]any{"freeleech": activeUntil(12)}), http.StatusNoContent)
	events := e.listTrackerEvents(e.tracker.Slug)
	if len(events) != 1 || events[0].State != domain.ActiveEventState {
		t.Fatalf("events = %+v, want the scheduled one merged and running", events)
	}
	if n := e.automationsFired(); n != 1 {
		t.Errorf("%d automations fired, want 1 (started)", n)
	}
}

// A sighting of a freeleech already running (entered by hand) extends it without starting it again.
func TestIngestIntoRunningEventFiresNothing(t *testing.T) {
	e := newIngestEnv(t)
	e.createEventAutomation(e.tracker.Slug, startedNode("freeleech"))
	e.createEvent(e.tracker.Slug, eventBody("freeleech", -2, 12))

	assertStatus(t, e.ingestEvents(0, map[string]any{"freeleech": activeUntil(36)}), http.StatusNoContent)
	if n := e.automationsFired(); n != 0 {
		t.Errorf("%d automations fired, want 0", n)
	}
}
