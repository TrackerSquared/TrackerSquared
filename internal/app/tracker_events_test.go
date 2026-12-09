package app

import (
	"fmt"
	"net/http"
	"slices"
	"strconv"
	"strings"
	"testing"
	"time"

	"github.com/TrackerSquared/TrackerSquared/internal/domain"
)

func trackerEventsURL(trackerSlug string) string {
	return fmt.Sprintf("/api/trackers/%s/tracker-events", trackerSlug)
}

func trackerEventURL(id int64) string { return fmt.Sprintf("/api/tracker-events/%d", id) }

// eventBody is a request body for an event running from now+start to now+end hours.
func eventBody(kind string, start, end float64) map[string]any {
	now := time.Now().UTC().Truncate(time.Second)
	return map[string]any{
		"kind":      kind,
		"starts_at": now.Add(time.Duration(start * float64(time.Hour))).Format(time.RFC3339),
		"ends_at":   now.Add(time.Duration(end * float64(time.Hour))).Format(time.RFC3339),
	}
}

func (e *testEnv) createEvent(trackerSlug string, body map[string]any) domain.TrackerEvent {
	e.t.Helper()
	rec := e.do(http.MethodPost, trackerEventsURL(trackerSlug)+"?trigger_events=false", body)
	assertStatus(e.t, rec, http.StatusCreated)
	return decodeJSON[domain.TrackerEvent](e.t, rec)
}

func (e *testEnv) eventRows() int {
	e.t.Helper()
	return e.rowCount("tracker_events", "")
}

func listedIDs(events []domain.TrackerEvent) []int64 {
	ids := []int64{}
	for _, ev := range events {
		ids = append(ids, ev.ID)
	}
	slices.Sort(ids)
	return ids
}

func sortedInts(ids ...int64) []int64 {
	slices.Sort(ids)
	return ids
}

// ---- create ----

func TestTrackerEventsCreate(t *testing.T) {
	e := newTestEnv(t)
	e.seedTracker("abc", true)
	body := eventBody("freeleech", -1, 24)

	got := e.createEvent("abc", body)
	if got.ID == 0 || got.TrackerSlug != "abc" || got.Kind != domain.FreeleechEvent || got.State != domain.ActiveEventState {
		t.Errorf("created = %+v, want an id, tracker abc, freeleech, active", got)
	}
	wantStart, _ := time.Parse(time.RFC3339, body["starts_at"].(string))
	wantEnd, _ := time.Parse(time.RFC3339, body["ends_at"].(string))
	if !got.StartsAt.Equal(wantStart) || !got.EndsAt.Equal(wantEnd) {
		t.Errorf("created times = %v to %v, want %v to %v", got.StartsAt, got.EndsAt, wantStart, wantEnd)
	}

	rec := e.do(http.MethodGet, trackerEventURL(got.ID), nil)
	assertStatus(t, rec, http.StatusOK)
	if stored := decodeJSON[domain.TrackerEvent](t, rec); stored.ID != got.ID || !stored.EndsAt.Equal(wantEnd) {
		t.Errorf("GET created event = %+v, want event %d ending %v", stored, got.ID, wantEnd)
	}
}

// The state in the response comes from the times sent.
func TestTrackerEventsCreateStates(t *testing.T) {
	e := newTestEnv(t)
	e.seedTracker("abc", true)
	if got := e.createEvent("abc", eventBody("freeleech", 24, 48)); got.State != domain.ScheduledEventState {
		t.Errorf("future event state = %q, want scheduled", got.State)
	}
	if got := e.createEvent("abc", eventBody("freeleech", -48, -24)); got.State != domain.EndedEventState {
		t.Errorf("past event state = %q, want ended", got.State)
	}
	if got := e.createEvent("abc", eventBody("personal_freeleech", -1, 24)); got.State != domain.ActiveEventState {
		t.Errorf("current event state = %q, want active", got.State)
	}
}

// Times with an offset are the same instant as their UTC equivalent.
func TestTrackerEventsCreateWithOffset(t *testing.T) {
	e := newTestEnv(t)
	e.seedTracker("abc", true)
	start := time.Now().Add(24 * time.Hour).Truncate(time.Second).In(time.FixedZone("UTC+2", 2*60*60))
	end := start.Add(6 * time.Hour)
	got := e.createEvent("abc", map[string]any{
		"kind":      "freeleech",
		"starts_at": start.Format(time.RFC3339),
		"ends_at":   end.Format(time.RFC3339),
	})
	if !got.StartsAt.Equal(start) || !got.EndsAt.Equal(end) {
		t.Errorf("created times = %v to %v, want %v to %v", got.StartsAt, got.EndsAt, start, end)
	}
}

// Times are stored to the second, so fractions of a second are refused rather than silently dropped.
func TestTrackerEventsCreateRejectsFractionalSeconds(t *testing.T) {
	e := newTestEnv(t)
	e.seedTracker("abc", true)
	start := time.Now().UTC().Add(24 * time.Hour).Truncate(time.Second)
	for name, body := range map[string]map[string]any{
		"fractional start": {"kind": "freeleech", "starts_at": start.Add(250 * time.Millisecond).Format(time.RFC3339Nano), "ends_at": start.Add(6 * time.Hour).Format(time.RFC3339)},
		"fractional end":   {"kind": "freeleech", "starts_at": start.Format(time.RFC3339), "ends_at": start.Add(6*time.Hour + 750*time.Millisecond).Format(time.RFC3339Nano)},
	} {
		rec := e.do(http.MethodPost, trackerEventsURL("abc")+"?trigger_events=false", body)
		if rec.Code != http.StatusBadRequest {
			t.Errorf("%s: status = %d, want 400; body: %s", name, rec.Code, rec.Body.String())
		}
	}
	if n := e.eventRows(); n != 0 {
		t.Errorf("%d events stored, want 0", n)
	}

	// Zero fractions, as JavaScript's toISOString sends them, are whole seconds and fine.
	rec := e.do(http.MethodPost, trackerEventsURL("abc")+"?trigger_events=false", map[string]any{
		"kind": "freeleech", "starts_at": start.Format("2006-01-02T15:04:05.000Z07:00"), "ends_at": start.Add(6 * time.Hour).Format("2006-01-02T15:04:05.000Z07:00"),
	})
	assertStatus(t, rec, http.StatusCreated)
}

// Every bad create is a 400 and stores nothing.
func TestTrackerEventsCreateBadRequests(t *testing.T) {
	e := newTestEnv(t)
	e.seedTracker("abc", true)
	valid := func() map[string]any { return eventBody("freeleech", 24, 48) }
	with := func(key string, value any) map[string]any {
		b := valid()
		b[key] = value
		return b
	}
	without := func(key string) map[string]any {
		b := valid()
		delete(b, key)
		return b
	}

	cases := []struct {
		name  string
		query string
		body  any
	}{
		{"no trigger_events", "", valid()},
		{"empty trigger_events", "?trigger_events=", valid()},
		{"trigger_events not a bool", "?trigger_events=yes", valid()},
		{"trigger_events as 1", "?trigger_events=1", valid()},
		{"malformed json", "?trigger_events=false", `{"kind": "freeleech",`},
		{"unknown field", "?trigger_events=false", with("note", "big sale")},
		{"client sets state", "?trigger_events=false", with("state", "ended")},
		{"client sets id", "?trigger_events=false", with("id", 7)},
		{"unknown kind", "?trigger_events=false", with("kind", "silver")},
		{"missing kind", "?trigger_events=false", without("kind")},
		{"missing starts_at", "?trigger_events=false", without("starts_at")},
		{"missing ends_at", "?trigger_events=false", without("ends_at")},
		{"time without a zone", "?trigger_events=false", with("ends_at", "2030-01-01T12:00:00")},
		{"relative time", "?trigger_events=false", with("ends_at", "3d")},
		{"end before start", "?trigger_events=false", eventBody("freeleech", 48, 24)},
		{"end equals start", "?trigger_events=false", eventBody("freeleech", 24, 24)},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			rec := e.do(http.MethodPost, trackerEventsURL("abc")+c.query, c.body)
			assertStatus(t, rec, http.StatusBadRequest)
			if n := e.eventRows(); n != 0 {
				t.Errorf("%d events stored after a bad request, want 0", n)
			}
		})
	}
}

func TestTrackerEventsCreateUnknownTracker(t *testing.T) {
	e := newTestEnv(t)
	rec := e.do(http.MethodPost, trackerEventsURL("nope")+"?trigger_events=false", eventBody("freeleech", -1, 24))
	assertStatus(t, rec, http.StatusNotFound)
}

// An overlapping event of the same kind is a 409 that names the existing event, so the UI can offer
// to edit it instead.
func TestTrackerEventsCreateOverlapConflict(t *testing.T) {
	e := newTestEnv(t)
	e.seedTracker("abc", true)
	existing := e.createEvent("abc", eventBody("freeleech", -1, 24))

	rec := e.do(http.MethodPost, trackerEventsURL("abc")+"?trigger_events=false", eventBody("freeleech", 12, 48))
	assertStatus(t, rec, http.StatusConflict)
	if !strings.Contains(rec.Body.String(), strconv.FormatInt(existing.ID, 10)) {
		t.Errorf("409 body %q doesn't name event %d", rec.Body.String(), existing.ID)
	}
	if n := e.eventRows(); n != 1 {
		t.Errorf("%d events stored, want 1", n)
	}

	// a different kind is fine
	e.createEvent("abc", eventBody("personal_freeleech", 12, 48))
}

// trigger_events=true is accepted as well as false.
func TestTrackerEventsTriggerEventsTrue(t *testing.T) {
	e := newTestEnv(t)
	e.seedTracker("abc", true)
	rec := e.do(http.MethodPost, trackerEventsURL("abc")+"?trigger_events=true", eventBody("freeleech", -1, 24))
	assertStatus(t, rec, http.StatusCreated)
	ev := decodeJSON[domain.TrackerEvent](t, rec)

	rec = e.do(http.MethodPut, trackerEventURL(ev.ID)+"?trigger_events=true", eventBody("freeleech", -1, 48))
	assertStatus(t, rec, http.StatusOK)
	rec = e.do(http.MethodDelete, trackerEventURL(ev.ID)+"?trigger_events=true", nil)
	assertStatus(t, rec, http.StatusNoContent)
}

// ---- read ----

func TestTrackerEventsList(t *testing.T) {
	e := newTestEnv(t)
	e.seedTracker("abc", true)
	e.seedTracker("def", true)
	ended := e.createEvent("abc", eventBody("freeleech", -48, -24))
	running := e.createEvent("abc", eventBody("freeleech", -1, 24))
	otherRunning := e.createEvent("def", eventBody("personal_freeleech", -1, 6))
	scheduled := e.createEvent("def", eventBody("freeleech", 48, 72))

	rec := e.do(http.MethodGet, "/api/tracker-events", nil)
	assertStatus(t, rec, http.StatusOK)
	if got, want := listedIDs(decodeJSON[[]domain.TrackerEvent](t, rec)), sortedInts(ended.ID, running.ID, otherRunning.ID, scheduled.ID); !slices.Equal(got, want) {
		t.Errorf("GET /api/tracker-events = %v, want %v", got, want)
	}

	rec = e.do(http.MethodGet, trackerEventsURL("abc"), nil)
	assertStatus(t, rec, http.StatusOK)
	if got, want := listedIDs(decodeJSON[[]domain.TrackerEvent](t, rec)), sortedInts(ended.ID, running.ID); !slices.Equal(got, want) {
		t.Errorf("GET abc events = %v, want %v", got, want)
	}

	rec = e.do(http.MethodGet, "/api/tracker-events/active", nil)
	assertStatus(t, rec, http.StatusOK)
	if got, want := listedIDs(decodeJSON[[]domain.TrackerEvent](t, rec)), sortedInts(running.ID, otherRunning.ID); !slices.Equal(got, want) {
		t.Errorf("GET active events = %v, want %v", got, want)
	}
}

// from and to keep only events running at some point in the range.
func TestTrackerEventsListRange(t *testing.T) {
	e := newTestEnv(t)
	e.seedTracker("abc", true)
	e.createEvent("abc", eventBody("freeleech", -48, -24))
	running := e.createEvent("abc", eventBody("freeleech", -1, 24))
	e.createEvent("abc", eventBody("freeleech", 48, 72))

	now := time.Now().UTC()
	q := "?from=" + now.Format(time.RFC3339) + "&to=" + now.Add(12*time.Hour).Format(time.RFC3339)
	for _, path := range []string{"/api/tracker-events" + q, trackerEventsURL("abc") + q} {
		rec := e.do(http.MethodGet, path, nil)
		assertStatus(t, rec, http.StatusOK)
		if got := listedIDs(decodeJSON[[]domain.TrackerEvent](t, rec)); !slices.Equal(got, []int64{running.ID}) {
			t.Errorf("GET %s = %v, want only %d", path, got, running.ID)
		}
	}
}

func TestTrackerEventsListBadRequests(t *testing.T) {
	e := newTestEnv(t)
	e.seedTracker("abc", true)
	now := time.Now().UTC()
	for _, q := range []string{
		"?from=yesterday",
		"?to=2026-13-45",
		"?from=" + now.Format(time.RFC3339) + "&to=" + now.Add(-time.Hour).Format(time.RFC3339),
	} {
		for _, base := range []string{"/api/tracker-events", trackerEventsURL("abc")} {
			assertStatus(t, e.do(http.MethodGet, base+q, nil), http.StatusBadRequest)
		}
	}
}

func TestTrackerEventsListUnknownTracker(t *testing.T) {
	e := newTestEnv(t)
	assertStatus(t, e.do(http.MethodGet, trackerEventsURL("nope"), nil), http.StatusNotFound)
}

// No events is an empty JSON list, not null.
func TestTrackerEventsListEmpty(t *testing.T) {
	e := newTestEnv(t)
	e.seedTracker("abc", true)
	for _, path := range []string{"/api/tracker-events", "/api/tracker-events/active", trackerEventsURL("abc")} {
		rec := e.do(http.MethodGet, path, nil)
		assertStatus(t, rec, http.StatusOK)
		if body := strings.TrimSpace(rec.Body.String()); body != "[]" {
			t.Errorf("GET %s with no events = %s, want []", path, body)
		}
	}
}

func TestTrackerEventsGet(t *testing.T) {
	e := newTestEnv(t)
	assertStatus(t, e.do(http.MethodGet, trackerEventURL(42), nil), http.StatusNotFound)
	assertStatus(t, e.do(http.MethodGet, "/api/tracker-events/abc", nil), http.StatusBadRequest)
}

// ---- update ----

// An update replaces the event's kind and times and returns the stored event, whose state may have
// changed.
func TestTrackerEventsUpdate(t *testing.T) {
	e := newTestEnv(t)
	e.seedTracker("abc", true)
	ev := e.createEvent("abc", eventBody("freeleech", 24, 48))

	rec := e.do(http.MethodPut, trackerEventURL(ev.ID)+"?trigger_events=false", eventBody("personal_freeleech", -1, 48))
	assertStatus(t, rec, http.StatusOK)
	got := decodeJSON[domain.TrackerEvent](t, rec)
	if got.ID != ev.ID || got.TrackerSlug != "abc" || got.Kind != domain.PersonalFreeleechEvent || got.State != domain.ActiveEventState {
		t.Errorf("updated = %+v, want event %d on abc, personal freeleech, now active", got, ev.ID)
	}

	rec = e.do(http.MethodGet, trackerEventURL(ev.ID), nil)
	assertStatus(t, rec, http.StatusOK)
	if stored := decodeJSON[domain.TrackerEvent](t, rec); stored.State != got.State || stored.Kind != got.Kind || !stored.EndsAt.Equal(got.EndsAt) {
		t.Errorf("stored = %+v, want what the update returned %+v", stored, got)
	}
}

// Setting the end to now ends a running event.
func TestTrackerEventsUpdateEndNow(t *testing.T) {
	e := newTestEnv(t)
	e.seedTracker("abc", true)
	ev := e.createEvent("abc", eventBody("freeleech", -1, 24))

	body := map[string]any{"kind": "freeleech", "starts_at": ev.StartsAt.Format(time.RFC3339), "ends_at": time.Now().UTC().Format(time.RFC3339)}
	rec := e.do(http.MethodPut, trackerEventURL(ev.ID)+"?trigger_events=false", body)
	assertStatus(t, rec, http.StatusOK)
	if got := decodeJSON[domain.TrackerEvent](t, rec); got.State != domain.EndedEventState {
		t.Errorf("state after ending now = %q, want ended", got.State)
	}
}

func TestTrackerEventsUpdateBadRequests(t *testing.T) {
	e := newTestEnv(t)
	e.seedTracker("abc", true)
	ended := e.createEvent("abc", eventBody("freeleech", -48, -24))
	running := e.createEvent("abc", eventBody("freeleech", -1, 24))

	cases := []struct {
		name string
		path string
		body any
	}{
		{"no trigger_events", trackerEventURL(running.ID), eventBody("freeleech", -1, 48)},
		{"bad id", "/api/tracker-events/abc?trigger_events=false", eventBody("freeleech", -1, 48)},
		{"unknown field", trackerEventURL(running.ID) + "?trigger_events=false", map[string]any{"kind": "freeleech", "starts_at": running.StartsAt, "ends_at": running.EndsAt, "tracker_slug": "abc"}},
		{"client sets state", trackerEventURL(running.ID) + "?trigger_events=false", map[string]any{"kind": "freeleech", "starts_at": running.StartsAt, "ends_at": running.EndsAt, "state": "ended"}},
		{"end before start", trackerEventURL(running.ID) + "?trigger_events=false", eventBody("freeleech", 24, -1)},
		{"running event rescheduled", trackerEventURL(running.ID) + "?trigger_events=false", eventBody("freeleech", 2, 24)},
		{"ended event reopened", trackerEventURL(ended.ID) + "?trigger_events=false", eventBody("freeleech", -48, 0.5)},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			assertStatus(t, e.do(http.MethodPut, c.path, c.body), http.StatusBadRequest)
		})
	}

	// nothing changed
	for _, want := range []domain.TrackerEvent{ended, running} {
		rec := e.do(http.MethodGet, trackerEventURL(want.ID), nil)
		got := decodeJSON[domain.TrackerEvent](t, rec)
		if got.State != want.State || !got.StartsAt.Equal(want.StartsAt) || !got.EndsAt.Equal(want.EndsAt) {
			t.Errorf("event %d after bad updates = %+v, want unchanged %+v", want.ID, got, want)
		}
	}
}

func TestTrackerEventsUpdateOverlapConflict(t *testing.T) {
	e := newTestEnv(t)
	e.seedTracker("abc", true)
	running := e.createEvent("abc", eventBody("freeleech", -1, 24))
	scheduled := e.createEvent("abc", eventBody("freeleech", 48, 72))

	rec := e.do(http.MethodPut, trackerEventURL(scheduled.ID)+"?trigger_events=false", eventBody("freeleech", 12, 72))
	assertStatus(t, rec, http.StatusConflict)
	if !strings.Contains(rec.Body.String(), strconv.FormatInt(running.ID, 10)) {
		t.Errorf("409 body %q doesn't name event %d", rec.Body.String(), running.ID)
	}
}

func TestTrackerEventsUpdateMissing(t *testing.T) {
	e := newTestEnv(t)
	rec := e.do(http.MethodPut, trackerEventURL(42)+"?trigger_events=false", eventBody("freeleech", 24, 48))
	assertStatus(t, rec, http.StatusNotFound)
}

// ---- delete ----

func TestTrackerEventsDelete(t *testing.T) {
	e := newTestEnv(t)
	e.seedTracker("abc", true)
	ev := e.createEvent("abc", eventBody("freeleech", -1, 24))

	// trigger_events is required here too, and a refused delete removes nothing
	assertStatus(t, e.do(http.MethodDelete, trackerEventURL(ev.ID), nil), http.StatusBadRequest)
	assertStatus(t, e.do(http.MethodDelete, trackerEventURL(ev.ID)+"?trigger_events=maybe", nil), http.StatusBadRequest)
	if n := e.eventRows(); n != 1 {
		t.Fatalf("%d events after refused deletes, want 1", n)
	}

	assertStatus(t, e.do(http.MethodDelete, trackerEventURL(ev.ID)+"?trigger_events=false", nil), http.StatusNoContent)
	assertStatus(t, e.do(http.MethodGet, trackerEventURL(ev.ID), nil), http.StatusNotFound)
	assertStatus(t, e.do(http.MethodDelete, trackerEventURL(ev.ID)+"?trigger_events=false", nil), http.StatusNotFound)
	assertStatus(t, e.do(http.MethodDelete, "/api/tracker-events/abc?trigger_events=false", nil), http.StatusBadRequest)
}

// Deleting a tracker deletes its events.
func TestTrackerEventsGoWithTheirTracker(t *testing.T) {
	e := newTestEnv(t)
	e.seedTracker("abc", true)
	e.seedTracker("def", true)
	e.createEvent("abc", eventBody("freeleech", -1, 24))
	kept := e.createEvent("def", eventBody("freeleech", -1, 24))

	assertStatus(t, e.do(http.MethodDelete, "/api/trackers/abc", nil), http.StatusNoContent)
	rec := e.do(http.MethodGet, "/api/tracker-events", nil)
	assertStatus(t, rec, http.StatusOK)
	if got := listedIDs(decodeJSON[[]domain.TrackerEvent](t, rec)); !slices.Equal(got, []int64{kept.ID}) {
		t.Errorf("events after deleting tracker abc = %v, want only %d", got, kept.ID)
	}
}

// ---- scopes ----

// A read key can list and get events but not change them; a write key can't read them.
func TestTrackerEventsScopes(t *testing.T) {
	e := newKeysEnv(t)
	e.seedTracker("abc", true)
	ev := e.createEvent("abc", eventBody("freeleech", -1, 24))
	_, readKey := e.mustKey(domain.TrackerEventsReadScope)
	_, writeKey := e.mustKey(domain.TrackerEventsWriteScope)

	for _, path := range []string{"/api/tracker-events", "/api/tracker-events/active", trackerEventsURL("abc"), trackerEventURL(ev.ID)} {
		assertStatus(t, e.doWithKey(readKey, http.MethodGet, path, nil), http.StatusOK)
		assertStatus(t, e.doWithKey(writeKey, http.MethodGet, path, nil), http.StatusForbidden)
	}

	assertStatus(t, e.doWithKey(readKey, http.MethodPost, trackerEventsURL("abc")+"?trigger_events=false", eventBody("freeleech", 48, 72)), http.StatusForbidden)
	assertStatus(t, e.doWithKey(readKey, http.MethodPut, trackerEventURL(ev.ID)+"?trigger_events=false", eventBody("freeleech", -1, 48)), http.StatusForbidden)
	assertStatus(t, e.doWithKey(readKey, http.MethodDelete, trackerEventURL(ev.ID)+"?trigger_events=false", nil), http.StatusForbidden)
	if n := e.eventRows(); n != 1 {
		t.Errorf("%d events after a read key tried to write, want 1", n)
	}

	assertStatus(t, e.doWithKey(writeKey, http.MethodPost, trackerEventsURL("abc")+"?trigger_events=false", eventBody("freeleech", 48, 72)), http.StatusCreated)
	assertStatus(t, e.doWithKey(writeKey, http.MethodPut, trackerEventURL(ev.ID)+"?trigger_events=false", eventBody("freeleech", -1, 36)), http.StatusOK)
	assertStatus(t, e.doWithKey(writeKey, http.MethodDelete, trackerEventURL(ev.ID)+"?trigger_events=false", nil), http.StatusNoContent)
}
