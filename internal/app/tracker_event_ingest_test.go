package app

import (
	"net/http"
	"net/http/httptest"
	"strconv"
	"strings"
	"testing"
	"time"

	"github.com/TrackerSquared/TrackerSquared/internal/domain"
)

// The ingest payload's tracker_events field reports, per kind, "none" (checked, not running) or
// "active" with an absolute end. A missing kind means the source didn't check. Discrepancies
// raise notifications whose actions run through the generic action endpoint.

// hoursFromNow is now+h hours, to the second.
func hoursFromNow(h float64) time.Time {
	return time.Now().UTC().Truncate(time.Second).Add(time.Duration(h * float64(time.Hour)))
}

func activeUntil(h float64) map[string]any {
	return map[string]any{"state": "active", "ends_at": hoursFromNow(h).Format(time.RFC3339)}
}

var noneSeen = map[string]any{"state": "none"}

// ingestEvents posts a userscript payload polled at now+polled hours with these observations.
func (e *ingestEnv) ingestEvents(polled float64, events map[string]any) *httptest.ResponseRecorder {
	e.t.Helper()
	return e.ingest(success(hoursFromNow(polled), map[string]any{"tracker_events": events}))
}

func (e *testEnv) listTrackerEvents(trackerSlug string) []domain.TrackerEvent {
	e.t.Helper()
	rec := e.do(http.MethodGet, trackerEventsURL(trackerSlug), nil)
	assertStatus(e.t, rec, http.StatusOK)
	return decodeJSON[[]domain.TrackerEvent](e.t, rec)
}

func TestIngestCreatesTrackerEvent(t *testing.T) {
	e := newIngestEnv(t)
	assertStatus(t, e.ingestEvents(0, map[string]any{"freeleech": activeUntil(24), "personal_freeleech": noneSeen}), http.StatusNoContent)

	events := e.listTrackerEvents(e.tracker.Slug)
	if len(events) != 1 {
		t.Fatalf("events = %+v, want 1", events)
	}
	if ev := events[0]; ev.Kind != domain.FreeleechEvent || ev.State != domain.ActiveEventState || !ev.EndsAt.Equal(hoursFromNow(24)) {
		t.Errorf("event = %+v, want an active freeleech ending in 24h", ev)
	}
	if n := e.rowCount("data_points", ""); n != 1 {
		t.Errorf("data_points rows = %d, want the payload's point as well", n)
	}
}

func TestIngestExtendsTrackerEvent(t *testing.T) {
	e := newIngestEnv(t)
	created := e.createEvent(e.tracker.Slug, eventBody("freeleech", -2, 12))
	assertStatus(t, e.ingestEvents(0, map[string]any{"freeleech": activeUntil(36)}), http.StatusNoContent)

	rec := e.do(http.MethodGet, trackerEventURL(created.ID), nil)
	assertStatus(t, rec, http.StatusOK)
	if got := decodeJSON[domain.TrackerEvent](t, rec); !got.EndsAt.Equal(hoursFromNow(36)) || !got.StartsAt.Equal(created.StartsAt) {
		t.Errorf("event = %+v, want %v..%v", got, created.StartsAt, hoursFromNow(36))
	}
	if n := e.rowCount("notifications", ""); n != 0 {
		t.Errorf("%d notifications, want none: extensions are silent", n)
	}
}

// Freeleech without an end is stored with an estimated one, and the notification asking for the
// real one links to the event. Saving the event through the API sets its end for good.
func TestIngestTrackerEventWithoutEnd(t *testing.T) {
	e := newIngestEnv(t)
	running := map[string]any{"freeleech": map[string]any{"state": "active"}}
	assertStatus(t, e.ingestEvents(-1, running), http.StatusNoContent)
	events := e.listTrackerEvents(e.tracker.Slug)
	if len(events) != 1 {
		t.Fatalf("events = %+v, want 1", events)
	}
	if ev := events[0]; ev.State != domain.ActiveEventState || !ev.EndsAtEstimated || !ev.EndsAt.After(time.Now()) {
		t.Errorf("event = %+v, want active with an estimated end to come", ev)
	}

	rec := e.do(http.MethodGet, "/api/notifications", nil)
	assertStatus(t, rec, http.StatusOK)
	notifications := decodeJSON[[]struct {
		Actions []map[string]any `json:"actions"`
	}](t, rec)
	if len(notifications) != 1 || len(notifications[0].Actions) != 1 {
		t.Fatalf("notifications = %+v, want one with one action", notifications)
	}
	action := notifications[0].Actions[0]
	if want := "/trackers/" + e.tracker.Slug + "?event=" + strconv.FormatInt(events[0].ID, 10); action["link"] != want {
		t.Errorf("link = %v, want %q", action["link"], want)
	}
	if _, isOk := action["action"]; isOk {
		t.Errorf("action = %+v, want only a link", action)
	}

	body := map[string]any{
		"kind":      "freeleech",
		"starts_at": events[0].StartsAt.Format(time.RFC3339),
		"ends_at":   hoursFromNow(12).Format(time.RFC3339),
	}
	assertStatus(t, e.do(http.MethodPut, trackerEventURL(events[0].ID)+"?trigger_events=false", body), http.StatusOK)
	saved := e.listTrackerEvents(e.tracker.Slug)
	assertStatus(t, e.ingestEvents(0, running), http.StatusNoContent)
	after := e.listTrackerEvents(e.tracker.Slug)
	if len(after) != 1 || after[0].EndsAtEstimated || !after[0].EndsAt.Equal(saved[0].EndsAt) {
		t.Errorf("events after another sync = %+v, want the saved end %v kept", after, saved[0].EndsAt)
	}
}

// Observations that can't be read are refused with a 400, and the payload's point is refused too.
func TestIngestRejectsBadTrackerEvents(t *testing.T) {
	cases := []struct {
		name   string
		events any
	}{
		{"unknown kind", map[string]any{"silver": noneSeen}},
		{"missing state", map[string]any{"freeleech": map[string]any{"ends_at": hoursFromNow(24).Format(time.RFC3339)}}},
		{"unknown state", map[string]any{"freeleech": map[string]any{"state": "yes"}}},
		{"empty end", map[string]any{"freeleech": map[string]any{"state": "active", "ends_at": ""}}},
		{"none with an end", map[string]any{"freeleech": map[string]any{"state": "none", "ends_at": hoursFromNow(24).Format(time.RFC3339)}}},
		{"relative end", map[string]any{"freeleech": map[string]any{"state": "active", "ends_at": "2d 4h"}}},
		{"fractional end", map[string]any{"freeleech": map[string]any{"state": "active", "ends_at": hoursFromNow(24).Add(500 * time.Millisecond).Format(time.RFC3339Nano)}}},
		{"unknown field", map[string]any{"freeleech": map[string]any{"state": "active", "ends_at": hoursFromNow(24).Format(time.RFC3339), "starts_at": hoursFromNow(-1).Format(time.RFC3339)}}},
		{"not an object", []any{"freeleech"}},
		{"boolean instead of an observation", map[string]any{"freeleech": true}},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			e := newIngestEnv(t)
			before := e.snapshotTables("data_points", "tracker_events")
			rec := e.ingest(success(hoursFromNow(0), map[string]any{"tracker_events": c.events}))
			assertStatus(t, rec, http.StatusBadRequest)
			e.assertTablesUnchanged(before)
		})
	}
}

// A countdown read as it runs out reports an end at or just before polling. That is old news,
// not a bad payload: the point is kept and no event is made.
func TestIngestKeepsPointWhenObservedEndHasPassed(t *testing.T) {
	cases := []struct {
		name string
		end  float64
	}{
		{"end when polled", 0},
		{"end before polled", -1},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			e := newIngestEnv(t)
			assertStatus(t, e.ingestEvents(0, map[string]any{"freeleech": activeUntil(c.end)}), http.StatusNoContent)
			if n := e.rowCount("data_points", ""); n != 1 {
				t.Errorf("data_points rows = %d, want the payload's point", n)
			}
			if events := e.listTrackerEvents(e.tracker.Slug); len(events) != 0 {
				t.Errorf("events = %+v, want none", events)
			}
		})
	}
}

// The userscript resends cached data during its cooldown. An old payload saying freeleech was
// running must not bring back an event the user has since ended.
func TestIngestStaleCachedPayloadAfterManualEnd(t *testing.T) {
	e := newIngestEnv(t)
	assertStatus(t, e.ingestEvents(-3, map[string]any{"freeleech": activeUntil(24)}), http.StatusNoContent)
	events := e.listTrackerEvents(e.tracker.Slug)
	if len(events) != 1 {
		t.Fatalf("events = %+v, want 1", events)
	}
	rec := e.do(http.MethodPut, trackerEventURL(events[0].ID)+"?trigger_events=false", map[string]any{
		"kind":      "freeleech",
		"starts_at": events[0].StartsAt.Format(time.RFC3339),
		"ends_at":   hoursFromNow(-1).Format(time.RFC3339),
	})
	assertStatus(t, rec, http.StatusOK)

	assertStatus(t, e.ingestEvents(-2, map[string]any{"freeleech": activeUntil(24)}), http.StatusNoContent)
	after := e.listTrackerEvents(e.tracker.Slug)
	if len(after) != 1 || after[0].State != domain.EndedEventState || !after[0].EndsAt.Equal(hoursFromNow(-1)) {
		t.Errorf("events after stale payload = %+v, want only the ended event, unchanged", after)
	}
}

// ---- discrepancy notifications and their actions ----

// discrepancy returns the one tracker event notification, failing unless there's exactly one.
func (e *ingestEnv) discrepancy() *domain.Notification {
	e.t.Helper()
	all, err := e.notificationRepo.GetAll(e.ctx)
	if err != nil {
		e.t.Fatalf("notifications: %v", err)
	}
	var found []*domain.Notification
	for _, n := range all {
		if len(n.Actions) > 0 && n.Actions[0].Action.Type == domain.TrackerEventAction {
			found = append(found, n)
		}
	}
	if len(found) != 1 {
		e.t.Fatalf("tracker event notifications = %+v, want 1", found)
	}
	return found[0]
}

// The "Update End Time" action from an earlier-end notification sets the observed end.
func TestIngestEarlierEndNotificationAction(t *testing.T) {
	e := newIngestEnv(t)
	created := e.createEvent(e.tracker.Slug, eventBody("freeleech", -2, 24))
	assertStatus(t, e.ingestEvents(0, map[string]any{"freeleech": activeUntil(12)}), http.StatusNoContent)

	n := e.discrepancy()
	if n.TrackerSlug == nil || *n.TrackerSlug != e.tracker.Slug || len(n.Actions) != 1 {
		t.Fatalf("notification = %+v, want one action for tracker %s", n, e.tracker.Slug)
	}
	rec := e.do(http.MethodGet, trackerEventURL(created.ID), nil)
	if got := decodeJSON[domain.TrackerEvent](t, rec); !got.EndsAt.Equal(created.EndsAt) {
		t.Errorf("end before the action = %v, want it unchanged at %v", got.EndsAt, created.EndsAt)
	}

	assertStatus(t, e.do(http.MethodPost, "/api/actions/execute", n.Actions[0].Action), http.StatusNoContent)
	rec = e.do(http.MethodGet, trackerEventURL(created.ID), nil)
	if got := decodeJSON[domain.TrackerEvent](t, rec); !got.EndsAt.Equal(hoursFromNow(12)) || got.State != domain.ActiveEventState {
		t.Errorf("event after the action = %+v, want active until %v", got, hoursFromNow(12))
	}
}

// The "End Now" action from a no-longer-detected notification ends the event.
func TestIngestNotDetectedNotificationAction(t *testing.T) {
	e := newIngestEnv(t)
	created := e.createEvent(e.tracker.Slug, eventBody("freeleech", -2, 24))
	assertStatus(t, e.ingestEvents(0, map[string]any{"freeleech": noneSeen}), http.StatusNoContent)

	n := e.discrepancy()
	rec := e.do(http.MethodGet, trackerEventURL(created.ID), nil)
	if got := decodeJSON[domain.TrackerEvent](t, rec); got.State != domain.ActiveEventState {
		t.Errorf("state before the action = %q, want active: ingestion never ends an event with a set end", got.State)
	}

	before := time.Now().UTC().Truncate(time.Second)
	assertStatus(t, e.do(http.MethodPost, "/api/actions/execute", n.Actions[0].Action), http.StatusNoContent)
	rec = e.do(http.MethodGet, trackerEventURL(created.ID), nil)
	got := decodeJSON[domain.TrackerEvent](t, rec)
	if got.State != domain.EndedEventState || got.EndsAt.Before(before) || got.EndsAt.After(time.Now()) {
		t.Errorf("event after the action = %+v, want ended now", got)
	}
}

func TestTrackerEventActionStatuses(t *testing.T) {
	cases := []struct {
		name    string
		target  string
		payload func(e *testEnv, id string) map[string]string
		want    int
	}{
		{"missing event", "end", func(e *testEnv, id string) map[string]string {
			return map[string]string{"event_id": "999", "trigger_events": "true"}
		}, http.StatusNotFound},
		{"missing trigger_events", "end", func(e *testEnv, id string) map[string]string {
			return map[string]string{"event_id": id}
		}, http.StatusBadRequest},
		{"bad event_id", "end", func(e *testEnv, id string) map[string]string {
			return map[string]string{"event_id": "first", "trigger_events": "true"}
		}, http.StatusBadRequest},
		{"unknown target", "extend", func(e *testEnv, id string) map[string]string {
			return map[string]string{"event_id": id, "trigger_events": "true"}
		}, http.StatusBadRequest},
		{"bad ends_at", "set_end", func(e *testEnv, id string) map[string]string {
			return map[string]string{"event_id": id, "ends_at": "soon", "trigger_events": "true"}
		}, http.StatusBadRequest},
		{"end before start", "set_end", func(e *testEnv, id string) map[string]string {
			return map[string]string{"event_id": id, "ends_at": hoursFromNow(-5).Format(time.RFC3339), "trigger_events": "true"}
		}, http.StatusBadRequest},
		{"end overlapping a scheduled event", "set_end", func(e *testEnv, id string) map[string]string {
			e.createEvent("abc", eventBody("freeleech", 30, 40))
			return map[string]string{"event_id": id, "ends_at": hoursFromNow(35).Format(time.RFC3339), "trigger_events": "true"}
		}, http.StatusConflict},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			e := newTestEnv(t)
			e.seedTracker("abc", true)
			created := e.createEvent("abc", eventBody("freeleech", -2, 24))
			payload := c.payload(e, strconv.FormatInt(created.ID, 10))
			before := e.snapshotTables("tracker_events")
			rec := e.do(http.MethodPost, "/api/actions/execute", actionBody("tracker_event", c.target, payload))
			if rec.Code != c.want {
				t.Errorf("status = %d, want %d; body: %s", rec.Code, c.want, strings.TrimSpace(rec.Body.String()))
			}
			e.assertTablesUnchanged(before)
		})
	}
}
