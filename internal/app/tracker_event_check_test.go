package app

import (
	"net/http"
	"testing"
	"time"

	"github.com/TrackerSquared/TrackerSquared/internal/domain"
)

// Tracker events move on their own as the clock passes their start and end, and every change to
// a tracker's events, whether made by hand or by the scheduled check, is announced on the events
// stream as a tracker_events message naming the tracker, so open pages refresh.

func (e *testEnv) eventState(id int64) domain.TrackerEventState {
	e.t.Helper()
	var state domain.TrackerEventState
	if err := e.db.QueryRow(`SELECT state FROM tracker_events WHERE id = ?`, id).Scan(&state); err != nil {
		e.t.Fatalf("event %d state: %v", id, err)
	}
	return state
}

// seedStoredEvent writes an event row as it would have been left before the app stopped,
// running from now+start to now+end hours.
func (e *testEnv) seedStoredEvent(trackerSlug, kind string, state domain.TrackerEventState, start, end float64) int64 {
	e.t.Helper()
	now := time.Now().UTC().Truncate(time.Second)
	at := func(h float64) string { return now.Add(time.Duration(h * float64(time.Hour))).Format(time.DateTime) }
	res, err := e.db.Exec(
		`INSERT INTO tracker_events (tracker_slug, kind, state, starts_at, ends_at, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)`,
		trackerSlug, kind, state, at(start), at(end), at(start), at(start),
	)
	if err != nil {
		e.t.Fatalf("seed event: %v", err)
	}
	id, _ := res.LastInsertId()
	return id
}

func TestStartSetsUpOneTrackerEventJob(t *testing.T) {
	e := newTestEnv(t)
	e.startApp()
	e.startApp()

	jobs, err := e.jobsRepo.GetJobsByCategory(e.ctx, domain.TrackerEventJob)
	if err != nil {
		t.Fatalf("GetJobsByCategory: %v", err)
	}
	if len(jobs) != 1 {
		t.Fatalf("tracker event jobs = %d, want 1", len(jobs))
	}
	if jobs[0].CooldownSeconds != 0 {
		t.Errorf("cooldown = %d, want 0 (every tick)", jobs[0].CooldownSeconds)
	}
}

// Events that started or ended while the app was off are caught up on as soon as it starts, and
// each change is announced. Events on inactive trackers move too.
func TestStartCatchesUpOnTrackerEvents(t *testing.T) {
	e := newTestEnv(t)
	e.seedTracker("abc", true)
	e.seedTracker("off", false)
	ended := e.seedStoredEvent("abc", "freeleech", domain.ActiveEventState, -24, -1)
	started := e.seedStoredEvent("abc", "personal_freeleech", domain.ScheduledEventState, -1, 24)
	missed := e.seedStoredEvent("off", "freeleech", domain.ScheduledEventState, -24, -1)
	upcoming := e.seedStoredEvent("off", "personal_freeleech", domain.ScheduledEventState, 1, 24)
	events := openEventStream(e, domain.TrackerEventEvent)

	e.startApp()

	caughtUp := func() bool {
		return e.eventState(ended) == domain.EndedEventState &&
			e.eventState(started) == domain.ActiveEventState &&
			e.eventState(missed) == domain.EndedEventState
	}
	deadline := time.Now().Add(5 * time.Second)
	for !caughtUp() && time.Now().Before(deadline) {
		time.Sleep(10 * time.Millisecond)
	}
	if !caughtUp() {
		t.Fatalf("after start: states = %q, %q, %q, want ended, active, ended",
			e.eventState(ended), e.eventState(started), e.eventState(missed))
	}
	if got := e.eventState(upcoming); got != domain.ScheduledEventState {
		t.Errorf("upcoming event state = %q, want scheduled", got)
	}
	assertAnnounced(t, events, "abc", "abc", "off")
}

func TestTrackerEventWritesAnnounceTracker(t *testing.T) {
	e := newTestEnv(t)
	e.seedTracker("abc", true)
	e.seedTracker("xyz", true)
	events := openEventStream(e, domain.TrackerEventEvent)

	created := e.createEvent("abc", eventBody("freeleech", 1, 24))
	assertAnnounced(t, events, "abc")

	assertStatus(t, e.do(http.MethodPut, trackerEventURL(created.ID)+"?trigger_events=false", eventBody("freeleech", 1, 48)), http.StatusOK)
	assertAnnounced(t, events, "abc")

	assertStatus(t, e.do(http.MethodDelete, trackerEventURL(created.ID)+"?trigger_events=false", nil), http.StatusNoContent)
	assertAnnounced(t, events, "abc")
}

// Event changes aren't data changes: they don't make the page refetch the tracker's stats.
func TestTrackerEventWritesAnnounceNoDataEvent(t *testing.T) {
	e := newTestEnv(t)
	e.seedTracker("abc", true)
	events := openDataEvents(e)

	e.createEvent("abc", eventBody("freeleech", 1, 24))
	assertAnnounced(t, events)
}

// A write that was refused changed nothing, so it announces nothing.
func TestTrackerEventRefusedWritesAnnounceNothing(t *testing.T) {
	e := newTestEnv(t)
	e.seedTracker("abc", true)
	existing := e.createEvent("abc", eventBody("freeleech", 1, 24))
	events := openEventStream(e, domain.TrackerEventEvent)

	for name, req := range map[string]struct {
		method, path string
		body         any
		want         int
	}{
		"overlapping create":  {http.MethodPost, trackerEventsURL("abc") + "?trigger_events=false", eventBody("freeleech", 2, 4), http.StatusConflict},
		"invalid create":      {http.MethodPost, trackerEventsURL("abc") + "?trigger_events=false", eventBody("silver", 2, 4), http.StatusBadRequest},
		"create without flag": {http.MethodPost, trackerEventsURL("abc"), eventBody("personal_freeleech", 2, 4), http.StatusBadRequest},
		"invalid update":      {http.MethodPut, trackerEventURL(existing.ID) + "?trigger_events=false", eventBody("freeleech", 4, 2), http.StatusBadRequest},
		"update missing":      {http.MethodPut, trackerEventURL(existing.ID+100) + "?trigger_events=false", eventBody("freeleech", 1, 24), http.StatusNotFound},
		"delete missing":      {http.MethodDelete, trackerEventURL(existing.ID+100) + "?trigger_events=false", nil, http.StatusNotFound},
	} {
		if rec := e.do(req.method, req.path, req.body); rec.Code != req.want {
			t.Errorf("%s: status = %d, want %d", name, rec.Code, req.want)
		}
	}
	assertAnnounced(t, events)
}
