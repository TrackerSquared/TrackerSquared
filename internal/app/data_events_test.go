package app

import (
	"bufio"
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/TrackerSquared/TrackerSquared/internal/domain"
)

// The data events stream tells the browser which trackers' data moved, so it can refetch
// them. Whatever changed the data (an edit, a userscript, a sync), each committed change
// announces each tracker it touched once, and a change that failed announces nothing.

const dataEventsURL = "/api/events"

// quietFor is how long a test listens for events that shouldn't arrive, and how long it
// waits for stragglers after the expected ones.
const quietFor = 300 * time.Millisecond

// openDataEvents connects to the events stream and returns the data events it delivers.
// It returns once the response headers have arrived: the handler subscribes before it
// writes them, so anything broadcast after this reaches the stream.
func openDataEvents(e *testEnv) <-chan domain.Event {
	e.t.Helper()
	return openEventStream(e, domain.DataEvent)
}

// openEventStream is openDataEvents for events of any one type.
func openEventStream(e *testEnv, eventType domain.EventType) <-chan domain.Event {
	e.t.Helper()
	srv := httptest.NewServer(e.mux)
	ctx, cancel := context.WithCancel(context.Background())
	e.t.Cleanup(func() { cancel(); srv.Close() })

	req, _ := http.NewRequestWithContext(ctx, http.MethodGet, srv.URL+dataEventsURL, nil)
	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		e.t.Fatalf("open data events: %v", err)
	}
	if resp.StatusCode != http.StatusOK {
		e.t.Fatalf("data events status = %d, want 200", resp.StatusCode)
	}
	if ct := resp.Header.Get("Content-Type"); ct != "text/event-stream" {
		e.t.Fatalf("data events content-type = %q, want text/event-stream", ct)
	}

	events := make(chan domain.Event, 100)
	go func() {
		defer resp.Body.Close()
		sc := bufio.NewScanner(resp.Body)
		for sc.Scan() {
			data, ok := strings.CutPrefix(sc.Text(), "data: ")
			if !ok {
				continue
			}
			var ev domain.Event
			if err := json.Unmarshal([]byte(data), &ev); err != nil {
				continue
			}
			// The stream also carries other types (a failed sync raises a notification);
			// only the one asked for matters here.
			if ev.Type != eventType {
				continue
			}
			events <- ev
		}
	}()
	return events
}

// collectEvents gathers what the stream delivers until it has been quiet for a while.
func collectEvents(events <-chan domain.Event) []domain.Event {
	var got []domain.Event
	for {
		select {
		case ev := <-events:
			got = append(got, ev)
		case <-time.After(quietFor):
			return got
		}
	}
}

// assertAnnounced fails unless the events, together, name exactly these trackers, each once.
func assertAnnounced(t *testing.T, events <-chan domain.Event, want ...string) {
	t.Helper()
	got := collectEvents(events)
	var named []string
	for _, ev := range got {
		named = append(named, ev.Trackers...)
	}
	slices.Sort(named)
	slices.Sort(want)
	if !slices.Equal(named, want) {
		t.Errorf("trackers announced = %q (events %+v), want each of %q once", named, got, want)
	}
}

func TestDataEventsPostAnnouncesTracker(t *testing.T) {
	e := newTestEnv(t)
	tr := e.seedTracker("one", true)
	events := openDataEvents(e)

	assertStatus(t, e.do(http.MethodPost, dataURL(tr.Slug, nil, ""), map[string]any{"source": "api", "upload": 1}), http.StatusNoContent)
	assertAnnounced(t, events, tr.Slug)
}

func TestDataEventsRejectedPostAnnouncesNothing(t *testing.T) {
	e := newTestEnv(t)
	tr := e.seedTracker("one", true)
	ts := crudBase
	e.seedPoint(point(tr.Slug, ts, domain.APISource, 1))
	events := openDataEvents(e)

	rec := e.do(http.MethodPost, dataURL(tr.Slug, nil, ""), map[string]any{"source": "api", "upload": 2, "timestamp": ts})
	if rec.Code < 400 {
		t.Fatalf("duplicate POST status = %d, want an error", rec.Code)
	}
	assertAnnounced(t, events)
}

func TestDataEventsPutAnnouncesTracker(t *testing.T) {
	e := newTestEnv(t)
	tr := e.seedTracker("one", true)
	ts := crudBase
	e.seedPoint(point(tr.Slug, ts, domain.APISource, 1))
	events := openDataEvents(e)

	assertStatus(t, e.do(http.MethodPut, dataURL(tr.Slug, &ts, "api"), map[string]any{"upload": 5}), http.StatusNoContent)
	assertAnnounced(t, events, tr.Slug)
}

// Deleting any point moves the tracker's stats, not only deleting its newest one.
func TestDataEventsDeleteAnnouncesTracker(t *testing.T) {
	for name, hours := range map[string]int{"newest point": 1, "older point": 0} {
		t.Run(name, func(t *testing.T) {
			e := newTestEnv(t)
			tr := e.seedTracker("one", true)
			e.seedPoint(point(tr.Slug, crudBase, domain.APISource, 1))
			e.seedPoint(point(tr.Slug, crudBase.Add(time.Hour), domain.APISource, 2))
			events := openDataEvents(e)

			ts := crudBase.Add(time.Duration(hours) * time.Hour)
			assertStatus(t, e.do(http.MethodDelete, dataURL(tr.Slug, &ts, "api"), nil), http.StatusNoContent)
			assertAnnounced(t, events, tr.Slug)
		})
	}
}

func TestDataEventsDeleteMissingAnnouncesNothing(t *testing.T) {
	e := newTestEnv(t)
	tr := e.seedTracker("one", true)
	events := openDataEvents(e)

	missing := crudBase.Add(9 * time.Hour)
	assertStatus(t, e.do(http.MethodDelete, dataURL(tr.Slug, &missing, "api"), nil), http.StatusNotFound)
	assertAnnounced(t, events)
}

func bulkEventBodies() map[string]map[string]any {
	return map[string]map[string]any{
		"delete":        {"action": "delete"},
		"clear_fields":  {"action": "clear_fields", "fields": []string{"upload"}},
		"change_source": {"action": "change_source", "source": "qui"},
	}
}

// A batch announces each tracker it touched once, however many of its points it held.
func TestDataEventsBulkAnnouncesEachTrackerOnce(t *testing.T) {
	for name, body := range bulkEventBodies() {
		t.Run(name, func(t *testing.T) {
			e := newTestEnv(t)
			one, two := e.seedTracker("one", true), e.seedTracker("two", true)
			var pts []domain.DataPK
			for i := range 3 {
				ts := crudBase.Add(time.Duration(i) * time.Hour)
				e.seedPoint(point(one.Slug, ts, domain.APISource, 1))
				pts = append(pts, domain.DataPK{TrackerSlug: one.Slug, Timestamp: ts, DataSource: domain.APISource})
			}
			e.seedPoint(point(two.Slug, crudBase, domain.APISource, 1))
			pts = append(pts, domain.DataPK{TrackerSlug: two.Slug, Timestamp: crudBase, DataSource: domain.APISource})
			events := openDataEvents(e)

			body["points"] = pts
			assertStatus(t, e.do(http.MethodPost, "/api/data/bulk", body), http.StatusOK)
			assertAnnounced(t, events, one.Slug, two.Slug)
		})
	}
}

// A batch that rolls back changed nothing, so it has nothing to announce.
func TestDataEventsFailedBulkAnnouncesNothing(t *testing.T) {
	for name, body := range bulkEventBodies() {
		t.Run(name, func(t *testing.T) {
			e := newTestEnv(t)
			tr := e.seedTracker("one", true)
			e.seedPoint(point(tr.Slug, crudBase, domain.APISource, 1))
			events := openDataEvents(e)

			body["points"] = []domain.DataPK{
				{TrackerSlug: tr.Slug, Timestamp: crudBase, DataSource: domain.APISource},
				{TrackerSlug: tr.Slug, Timestamp: crudBase.Add(9 * time.Hour), DataSource: domain.APISource},
			}
			if rec := e.do(http.MethodPost, "/api/data/bulk", body); rec.Code < 400 {
				t.Fatalf("bulk with a missing point status = %d, want an error", rec.Code)
			}
			assertAnnounced(t, events)
		})
	}
}

// The userscript case: data arrives from another tab and the open app should notice.
func TestDataEventsIngestAnnouncesTracker(t *testing.T) {
	e := newIngestEnv(t)
	events := openDataEvents(e.testEnv)

	assertStatus(t, e.ingest(success(ingestBase, nil)), http.StatusNoContent)
	assertAnnounced(t, events, e.tracker.Slug)
}

// A later step fails, the point is rolled back, and there is nothing to announce.
func TestDataEventsRolledBackIngestAnnouncesNothing(t *testing.T) {
	e := newIngestEnv(t)
	e.addCustomMetricDefinition()
	events := openDataEvents(e.testEnv)

	rec := e.ingest(success(ingestBase, map[string]any{"custom_metrics": map[string]any{"not_in_definition": 1}}))
	if rec.Code < 400 {
		t.Fatalf("ingest with an undeclared metric status = %d, want an error", rec.Code)
	}
	assertAnnounced(t, events)
}

// Syncing a source stores a point just like the userscript does, so it is announced too.
func TestDataEventsSyncSourceAnnouncesTracker(t *testing.T) {
	e := newTestEnv(t)
	site := e.syncSite(nil)
	events := openDataEvents(e)

	assertStatus(t, e.do(http.MethodPost, syncURL(site.tracker.Slug, "api"), nil), http.StatusNoContent)
	assertAnnounced(t, events, site.tracker.Slug)
}

func TestDataEventsSyncAllAnnouncesSyncedTrackers(t *testing.T) {
	e := newTestEnv(t)
	site := e.syncSite(nil)
	skipped := e.seedTracker("off", false)
	e.seedSource(skipped.Slug, domain.APISource, 3600)
	events := openDataEvents(e)

	assertStatus(t, e.do(http.MethodPost, "/api/trackers/sync", nil), http.StatusOK)
	assertAnnounced(t, events, site.tracker.Slug)
}

// eventsStatusWithKey opens the events stream with an API key and returns the status.
// The stream stays open on success, so the request is cancelled once headers arrive.
func eventsStatusWithKey(e *keysEnv, key string) int {
	e.t.Helper()
	srv := httptest.NewServer(e.server)
	defer srv.Close()
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()

	req, _ := http.NewRequestWithContext(ctx, http.MethodGet, srv.URL+dataEventsURL, nil)
	req.Header.Set("Authorization", "Bearer "+key)
	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		e.t.Fatalf("open events with key: %v", err)
	}
	resp.Body.Close()
	return resp.StatusCode
}

// The stream carries more than data (notifications too), so it has its own scope.
func TestEventsStreamNeedsEventsScope(t *testing.T) {
	e := newKeysEnv(t)

	_, events := e.mustKey(domain.EventsReadScope)
	if got := eventsStatusWithKey(e, events); got != http.StatusOK {
		t.Errorf("events:read key status = %d, want 200", got)
	}
	for _, scope := range []domain.KeyScope{domain.DataReadScope, domain.NotificationsReadScope} {
		_, key := e.mustKey(scope)
		if got := eventsStatusWithKey(e, key); got != http.StatusForbidden {
			t.Errorf("%s key status = %d, want 403", scope, got)
		}
	}
}
