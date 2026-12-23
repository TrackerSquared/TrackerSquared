package service

import (
	"context"
	"errors"
	"strconv"
	"sync"
	"testing"
	"time"

	"github.com/TrackerSquared/TrackerSquared/internal/domain"
	"github.com/TrackerSquared/TrackerSquared/internal/platform/units"
)

// Ingestion reports what a source saw for each kind of event. Applying an observation follows
// these rules, in order:
//   - stale guard: an observation polled before the latest end among the tracker's ended events
//     of that kind is ignored, so a cached payload can't bring an event back
//   - an observed end that has already passed is ignored
//   - no running event: one is created, merging any scheduled event of that kind it overlaps or
//     touches
//   - a later end on the running event extends it silently
//   - anything else (an earlier end, or "none" while an event runs) raises a discrepancy
//     notification and changes nothing. Ingestion never ends an event with a set end.
//
// Events whose end is only estimated follow the rules in tracker_event_estimate_test.go.
//
// Ended events are never changed by ingestion. Discrepancy notifications are deduplicated on the
// event and the type of discrepancy, not the observed time, since scraped countdowns drift.

var noneObserved = domain.TrackerEventObservation{State: domain.NoneObserved}

// until is an observation of an event running until now+h hours.
func (f *eventsFixture) until(h float64) domain.TrackerEventObservation {
	end := f.hours(h)
	return domain.TrackerEventObservation{State: domain.ActiveObserved, EndsAt: &end}
}

type observeResult struct {
	changed bool
	notif   *domain.Notification
}

// observe applies an observation polled at now+polled hours, inside a transaction as ingestion
// does, failing the test on an error.
func (f *eventsFixture) observe(trackerSlug string, kind domain.TrackerEventKind, obs domain.TrackerEventObservation, polled float64) observeResult {
	f.t.Helper()
	var res observeResult
	err := f.transactor.WithinTx(f.ctx, func(ctx context.Context) error {
		var err error
		var change *domain.TrackerEventChange
		change, res.notif, err = f.events.ApplyObservation(ctx, f.mustTracker(trackerSlug), kind, obs, f.hours(polled), observeWindow*time.Hour)
		res.changed = change != nil
		return err
	})
	if err != nil {
		f.t.Fatalf("ApplyObservation %s %+v polled at %vh: %v", kind, obs, polled, err)
	}
	return res
}

func (f *eventsFixture) listEvents(trackerSlug string) []*domain.TrackerEvent {
	f.t.Helper()
	events, err := f.repo.ListByTracker(f.ctx, trackerSlug, nil, nil)
	if err != nil {
		f.t.Fatalf("list events for %s: %v", trackerSlug, err)
	}
	return events
}

// only returns the tracker's single event, failing unless there's exactly one.
func (f *eventsFixture) only(trackerSlug string) *domain.TrackerEvent {
	f.t.Helper()
	events := f.listEvents(trackerSlug)
	if len(events) != 1 {
		f.t.Fatalf("tracker %s has %d events, want 1: %+v", trackerSlug, len(events), events)
	}
	return events[0]
}

func (f *eventsFixture) assertTimes(e *domain.TrackerEvent, start, end time.Time) {
	f.t.Helper()
	if !e.StartsAt.Equal(start) || !e.EndsAt.Equal(end) {
		f.t.Errorf("event %d runs %v..%v, want %v..%v", e.ID, e.StartsAt, e.EndsAt, start, end)
	}
}

func assertNothingHappened(t *testing.T, res observeResult) {
	t.Helper()
	if res.changed {
		t.Error("changed = true, want false")
	}
	if res.notif != nil {
		t.Errorf("notification = %+v, want none", res.notif)
	}
}

// assertUntouched fails unless the event is stored as before. updated_at is stored to the second,
// so a write within the same second is only caught by the other fields.
func (f *eventsFixture) assertUntouched(before *domain.TrackerEvent) {
	f.t.Helper()
	got := f.stored(before.ID)
	if got.State != before.State || !got.StartsAt.Equal(before.StartsAt) || !got.EndsAt.Equal(before.EndsAt) || !got.UpdatedAt.Equal(before.UpdatedAt.Truncate(time.Second)) {
		f.t.Errorf("event %d changed: got %+v, want %+v", before.ID, got, before)
	}
}

// ---- creating ----

func TestApplyObservationCreatesEvent(t *testing.T) {
	f := newEventsFixture(t, "abc")
	res := f.observe("abc", domain.FreeleechEvent, f.until(24), 0)
	if !res.changed || res.notif != nil {
		t.Errorf("result = %+v, want changed and no notification", res)
	}
	e := f.only("abc")
	if e.Kind != domain.FreeleechEvent || e.State != domain.ActiveEventState {
		t.Errorf("event = %s %s, want an active freeleech", e.State, e.Kind)
	}
	f.assertTimes(e, f.hours(0), f.hours(24))
}

// The start isn't known, so the event starts when the source saw it, to the second.
func TestApplyObservationStartsAtPolledTime(t *testing.T) {
	f := newEventsFixture(t, "abc")
	polled := f.now.Add(-90*time.Minute + 750*time.Millisecond)
	err := f.transactor.WithinTx(f.ctx, func(ctx context.Context) error {
		_, _, err := f.events.ApplyObservation(ctx, f.mustTracker("abc"), domain.FreeleechEvent, f.until(24), polled, observeWindow*time.Hour)
		return err
	})
	if err != nil {
		t.Fatalf("ApplyObservation: %v", err)
	}
	f.assertTimes(f.only("abc"), polled.Truncate(time.Second), f.hours(24))
}

func TestApplyObservationCreatesEachKind(t *testing.T) {
	f := newEventsFixture(t, "abc")
	f.observe("abc", domain.FreeleechEvent, f.until(24), 0)
	f.observe("abc", domain.PersonalFreeleechEvent, f.until(12), 0)
	site, err := f.repo.GetActive(f.ctx, "abc", domain.FreeleechEvent)
	if err != nil {
		t.Fatalf("active freeleech: %v", err)
	}
	personal, err := f.repo.GetActive(f.ctx, "abc", domain.PersonalFreeleechEvent)
	if err != nil {
		t.Fatalf("active personal freeleech: %v", err)
	}
	if site.ID == personal.ID || !site.EndsAt.Equal(f.hours(24)) || !personal.EndsAt.Equal(f.hours(12)) {
		t.Errorf("site = %+v, personal = %+v, want two separate events", site, personal)
	}
}

func TestApplyObservationKeepsTrackersApart(t *testing.T) {
	f := newEventsFixture(t, "abc", "xyz")
	running := f.create("xyz", domain.FreeleechEvent, -1, 48)
	f.observe("abc", domain.FreeleechEvent, f.until(24), 0)
	f.assertTimes(f.only("abc"), f.hours(0), f.hours(24))
	f.assertUntouched(running)
}

// ---- merging with scheduled events ----

// A scheduled event the observed freeleech overlaps or touches is the same freeleech: it's kept,
// widened and made active, and nothing else is stored.
func TestApplyObservationMergesScheduled(t *testing.T) {
	cases := []struct {
		name               string
		schedStart, endObs float64
		wantEnd            float64
	}{
		{"observed end inside the scheduled event", 4, 6, 8},
		{"observed end past the scheduled event", 4, 10, 10},
		{"observed end touching the scheduled start", 4, 4, 8},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			f := newEventsFixture(t, "abc")
			scheduled := f.create("abc", domain.FreeleechEvent, c.schedStart, 8)
			res := f.observe("abc", domain.FreeleechEvent, f.until(c.endObs), 0)
			if !res.changed || res.notif != nil {
				t.Errorf("result = %+v, want changed and no notification", res)
			}
			e := f.only("abc")
			if e.ID != scheduled.ID {
				t.Errorf("kept event %d, want the scheduled event %d", e.ID, scheduled.ID)
			}
			if e.State != domain.ActiveEventState {
				t.Errorf("state = %q, want active", e.State)
			}
			f.assertTimes(e, f.hours(0), f.hours(c.wantEnd))
		})
	}
}

// When the observation joins several scheduled events, the one starting first is kept and the
// others are deleted.
func TestApplyObservationMergesSeveralScheduled(t *testing.T) {
	f := newEventsFixture(t, "abc")
	first := f.create("abc", domain.FreeleechEvent, 2, 4)
	f.create("abc", domain.FreeleechEvent, 6, 9)
	f.observe("abc", domain.FreeleechEvent, f.until(7), 0)
	e := f.only("abc")
	if e.ID != first.ID {
		t.Errorf("kept event %d, want the earliest scheduled event %d", e.ID, first.ID)
	}
	f.assertTimes(e, f.hours(0), f.hours(9))
	if e.State != domain.ActiveEventState {
		t.Errorf("state = %q, want active", e.State)
	}
}

func TestApplyObservationLeavesSeparateScheduled(t *testing.T) {
	f := newEventsFixture(t, "abc")
	later := f.create("abc", domain.FreeleechEvent, 30, 40)
	f.observe("abc", domain.FreeleechEvent, f.until(24), 0)
	if n := f.eventCount(); n != 2 {
		t.Errorf("%d events, want the new one and the later scheduled one", n)
	}
	f.assertUntouched(later)
}

// Site and personal freeleech never merge.
func TestApplyObservationDoesNotMergeOtherKinds(t *testing.T) {
	f := newEventsFixture(t, "abc")
	personal := f.create("abc", domain.PersonalFreeleechEvent, 2, 8)
	f.observe("abc", domain.FreeleechEvent, f.until(6), 0)
	if n := f.eventCount(); n != 2 {
		t.Errorf("%d events, want 2", n)
	}
	f.assertUntouched(personal)
}

// ---- extending ----

// A later end extends the running event, whoever created it, and keeps its start.
func TestApplyObservationExtends(t *testing.T) {
	f := newEventsFixture(t, "abc")
	running := f.create("abc", domain.FreeleechEvent, -5, 24)
	res := f.observe("abc", domain.FreeleechEvent, f.until(48), 0)
	if !res.changed || res.notif != nil {
		t.Errorf("result = %+v, want changed and no notification", res)
	}
	e := f.only("abc")
	if e.ID != running.ID || e.State != domain.ActiveEventState {
		t.Errorf("event = %+v, want event %d still active", e, running.ID)
	}
	f.assertTimes(e, f.hours(-5), f.hours(48))
}

// An observation polled before the running event's start doesn't move the start back.
func TestApplyObservationExtensionKeepsLaterStart(t *testing.T) {
	f := newEventsFixture(t, "abc")
	f.create("abc", domain.FreeleechEvent, -1, 24)
	f.observe("abc", domain.FreeleechEvent, f.until(48), -2)
	f.assertTimes(f.only("abc"), f.hours(-1), f.hours(48))
}

// Extending into a scheduled event merges it into the running one.
func TestApplyObservationExtensionMergesScheduled(t *testing.T) {
	f := newEventsFixture(t, "abc")
	running := f.create("abc", domain.FreeleechEvent, -1, 4)
	f.create("abc", domain.FreeleechEvent, 6, 10)
	f.observe("abc", domain.FreeleechEvent, f.until(8), 0)
	e := f.only("abc")
	if e.ID != running.ID || e.State != domain.ActiveEventState {
		t.Errorf("event = %+v, want the running event %d, active", e, running.ID)
	}
	f.assertTimes(e, f.hours(-1), f.hours(10))
}

func TestApplyObservationSameEndChangesNothing(t *testing.T) {
	f := newEventsFixture(t, "abc")
	running := f.create("abc", domain.FreeleechEvent, -1, 24)
	assertNothingHappened(t, f.observe("abc", domain.FreeleechEvent, f.until(24), 0))
	f.assertUntouched(running)
}

// ---- discrepancies ----

func TestApplyObservationEarlierEndIsDiscrepancy(t *testing.T) {
	f := newEventsFixture(t, "abc")
	running := f.create("abc", domain.FreeleechEvent, -1, 24)
	res := f.observe("abc", domain.FreeleechEvent, f.until(12), 0)
	if res.changed {
		t.Error("changed = true, want false")
	}
	f.assertUntouched(running)
	n := res.notif
	if n == nil {
		t.Fatal("no notification, want an earlier-end discrepancy")
	}
	if n.TrackerSlug == nil || *n.TrackerSlug != "abc" {
		t.Errorf("notification tracker = %v, want abc", n.TrackerSlug)
	}
	wantKey := "tracker_event:" + strconv.FormatInt(running.ID, 10) + ":earlier_end"
	if n.DuplicationKey == nil || *n.DuplicationKey != wantKey {
		t.Errorf("duplication key = %v, want %q", n.DuplicationKey, wantKey)
	}
	if len(n.Actions) != 1 {
		t.Fatalf("actions = %+v, want one update-end action", n.Actions)
	}
	a := n.Actions[0].Action
	if a.Type != domain.TrackerEventAction || a.Target != domain.SetTrackerEventEnd {
		t.Errorf("action = %s/%s, want %s/%s", a.Type, a.Target, domain.TrackerEventAction, domain.SetTrackerEventEnd)
	}
	if a.Payload["event_id"] != strconv.FormatInt(running.ID, 10) {
		t.Errorf("action event_id = %q, want %d", a.Payload["event_id"], running.ID)
	}
	if end, err := time.Parse(time.RFC3339, a.Payload["ends_at"]); err != nil || !end.Equal(f.hours(12)) {
		t.Errorf("action ends_at = %q, want the observed end %v", a.Payload["ends_at"], f.hours(12))
	}
	if a.Payload["trigger_events"] == "" {
		t.Error("action has no trigger_events")
	}
}

// "None" while an event with a set end runs never ends it: it raises a notification offering to.
func TestApplyObservationNoneWhileRunningIsDiscrepancy(t *testing.T) {
	f := newEventsFixture(t, "abc")
	running := f.create("abc", domain.FreeleechEvent, -1, 24)
	res := f.observe("abc", domain.FreeleechEvent, noneObserved, 0)
	if res.changed {
		t.Error("changed = true, want false")
	}
	f.assertUntouched(running)
	n := res.notif
	if n == nil {
		t.Fatal("no notification, want a no-longer-detected discrepancy")
	}
	wantKey := "tracker_event:" + strconv.FormatInt(running.ID, 10) + ":not_detected"
	if n.DuplicationKey == nil || *n.DuplicationKey != wantKey {
		t.Errorf("duplication key = %v, want %q", n.DuplicationKey, wantKey)
	}
	if len(n.Actions) != 1 {
		t.Fatalf("actions = %+v, want one end-now action", n.Actions)
	}
	a := n.Actions[0].Action
	if a.Type != domain.TrackerEventAction || a.Target != domain.EndTrackerEvent || a.Payload["event_id"] != strconv.FormatInt(running.ID, 10) {
		t.Errorf("action = %+v, want end event %d", a, running.ID)
	}
}

// Discrepancies concern the running event of the observed kind only.
func TestApplyObservationNoneWithoutRunningEvent(t *testing.T) {
	cases := []struct {
		name  string
		setup func(f *eventsFixture)
	}{
		{"no events", func(f *eventsFixture) {}},
		{"only a scheduled event", func(f *eventsFixture) { f.create("abc", domain.FreeleechEvent, 2, 8) }},
		{"only an ended event", func(f *eventsFixture) { f.create("abc", domain.FreeleechEvent, -8, -2) }},
		{"a running event of the other kind", func(f *eventsFixture) { f.create("abc", domain.PersonalFreeleechEvent, -1, 8) }},
		{"a running event on another tracker", func(f *eventsFixture) { f.create("xyz", domain.FreeleechEvent, -1, 8) }},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			f := newEventsFixture(t, "abc", "xyz")
			c.setup(f)
			before := f.eventCount()
			assertNothingHappened(t, f.observe("abc", domain.FreeleechEvent, noneObserved, 0))
			if n := f.eventCount(); n != before {
				t.Errorf("%d events, want %d", n, before)
			}
		})
	}
}

// ---- stale and past observations ----

// A cached payload polled before the last event ended must not create or reopen anything.
func TestApplyObservationStaleGuard(t *testing.T) {
	f := newEventsFixture(t, "abc")
	ended := f.create("abc", domain.FreeleechEvent, -10, -2)
	assertNothingHappened(t, f.observe("abc", domain.FreeleechEvent, f.until(24), -3))
	if n := f.eventCount(); n != 1 {
		t.Errorf("%d events, want only the ended one", n)
	}
	f.assertUntouched(ended)
}

// The guard compares with the latest ended event, not any ended event.
func TestApplyObservationStaleGuardUsesLatestEnded(t *testing.T) {
	f := newEventsFixture(t, "abc")
	f.create("abc", domain.FreeleechEvent, -20, -15)
	f.create("abc", domain.FreeleechEvent, -10, -2)
	assertNothingHappened(t, f.observe("abc", domain.FreeleechEvent, f.until(24), -5))
	if n := f.eventCount(); n != 2 {
		t.Errorf("%d events, want only the two ended ones", n)
	}
}

// A stale "none" raises nothing either, even with an event running.
func TestApplyObservationStaleGuardAppliesToNone(t *testing.T) {
	f := newEventsFixture(t, "abc")
	f.create("abc", domain.FreeleechEvent, -10, -2)
	running := f.create("abc", domain.FreeleechEvent, -1, 24)
	assertNothingHappened(t, f.observe("abc", domain.FreeleechEvent, noneObserved, -3))
	f.assertUntouched(running)
}

// A stale earlier end raises nothing.
func TestApplyObservationStaleGuardAppliesToEarlierEnd(t *testing.T) {
	f := newEventsFixture(t, "abc")
	f.create("abc", domain.FreeleechEvent, -10, -2)
	running := f.create("abc", domain.FreeleechEvent, -1, 24)
	assertNothingHappened(t, f.observe("abc", domain.FreeleechEvent, f.until(12), -3))
	f.assertUntouched(running)
}

// Polled at or after the latest end isn't stale.
func TestApplyObservationAfterLatestEnded(t *testing.T) {
	for _, polled := range []float64{-2, -1} {
		t.Run(strconv.FormatFloat(polled, 'f', -1, 64), func(t *testing.T) {
			f := newEventsFixture(t, "abc")
			ended := f.create("abc", domain.FreeleechEvent, -10, -2)
			res := f.observe("abc", domain.FreeleechEvent, f.until(24), polled)
			if !res.changed {
				t.Fatal("changed = false, want a new event")
			}
			if n := f.eventCount(); n != 2 {
				t.Errorf("%d events, want the ended one and a new one", n)
			}
			f.assertUntouched(ended)
		})
	}
}

// The guard is per kind and per tracker.
func TestApplyObservationStaleGuardIsPerKindAndTracker(t *testing.T) {
	f := newEventsFixture(t, "abc", "xyz")
	f.create("abc", domain.PersonalFreeleechEvent, -10, -2)
	f.create("xyz", domain.FreeleechEvent, -10, -2)
	if res := f.observe("abc", domain.FreeleechEvent, f.until(24), -3); !res.changed {
		t.Error("changed = false, want a new event: the ended events are another kind or tracker")
	}
}

// An observed end that has already passed is old news, not a new event or a discrepancy.
func TestApplyObservationIgnoresPassedEnd(t *testing.T) {
	cases := []struct {
		name  string
		setup func(f *eventsFixture)
	}{
		{"no events", func(f *eventsFixture) {}},
		{"a running event", func(f *eventsFixture) { f.create("abc", domain.FreeleechEvent, -10, 24) }},
		{"a scheduled event", func(f *eventsFixture) { f.create("abc", domain.FreeleechEvent, 2, 8) }},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			f := newEventsFixture(t, "abc")
			c.setup(f)
			before := f.listEvents("abc")
			assertNothingHappened(t, f.observe("abc", domain.FreeleechEvent, f.until(-1), -5))
			after := f.listEvents("abc")
			if len(after) != len(before) {
				t.Errorf("%d events, want %d", len(after), len(before))
			}
			for _, e := range before {
				f.assertUntouched(e)
			}
		})
	}
}

// ---- ended events ----

// A freeleech seen after an event ended is a new event; the ended one is never changed.
func TestApplyObservationNeverTouchesEnded(t *testing.T) {
	cases := []struct {
		name  string
		obs   func(f *eventsFixture) domain.TrackerEventObservation
		start float64
		end   float64
	}{
		{"active, starting after the end", func(f *eventsFixture) domain.TrackerEventObservation { return f.until(24) }, -10, -2},
		{"active, touching the end", func(f *eventsFixture) domain.TrackerEventObservation { return f.until(24) }, -10, -1},
		{"none", func(f *eventsFixture) domain.TrackerEventObservation { return noneObserved }, -10, -2},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			f := newEventsFixture(t, "abc")
			ended := f.create("abc", domain.FreeleechEvent, c.start, c.end)
			f.observe("abc", domain.FreeleechEvent, c.obs(f), -1)
			f.assertUntouched(ended)
		})
	}
}

func TestApplyObservationAfterManualEndCreatesNewEvent(t *testing.T) {
	f := newEventsFixture(t, "abc")
	running := f.create("abc", domain.FreeleechEvent, -5, 24)
	end := f.edit(running, -5, 0)
	if err := f.events.Update(f.ctx, end, false); err != nil {
		t.Fatalf("end now: %v", err)
	}
	ended := f.stored(running.ID)
	if ended.State != domain.EndedEventState {
		t.Fatalf("state after end now = %q, want ended", ended.State)
	}

	res := f.observe("abc", domain.FreeleechEvent, f.until(24), 0)
	if !res.changed {
		t.Fatal("changed = false, want a new event")
	}
	f.assertUntouched(ended)
	active, err := f.repo.GetActive(f.ctx, "abc", domain.FreeleechEvent)
	if err != nil || active.ID == running.ID {
		t.Errorf("active = %+v, %v; want a new event", active, err)
	}
}

// ---- through ingestion ----

func newObservationFixture(t *testing.T, trackerSlugs ...string) *eventsFixture {
	t.Helper()
	f := newEventsFixture(t, trackerSlugs...)
	for _, slug := range trackerSlugs {
		f.seedSource(slug, domain.UserscriptSource, 3600)
	}
	return f
}

// ingest sends a userscript payload polled at now+polled hours carrying these observations.
func (f *eventsFixture) ingest(trackerSlug string, polled float64, events map[domain.TrackerEventKind]domain.TrackerEventObservation) error {
	f.t.Helper()
	upload := int64(1000)
	return f.ingestion.IngestData(f.ctx, &domain.TrackerData{
		DataSource:    domain.UserscriptSource,
		PolledAt:      f.hours(polled),
		Upload:        (*units.ByteSize)(&upload),
		TrackerEvents: events,
	}, f.mustTracker(trackerSlug))
}

// eventNotifications counts the stored tracker event discrepancy notifications.
func (f *eventsFixture) eventNotifications() int {
	f.t.Helper()
	var n int
	if err := f.db.QueryRow(`SELECT COUNT(*) FROM notifications WHERE duplication_key LIKE 'tracker_event:%'`).Scan(&n); err != nil {
		f.t.Fatalf("count notifications: %v", err)
	}
	return n
}

func TestIngestAppliesObservations(t *testing.T) {
	f := newObservationFixture(t, "abc")
	err := f.ingest("abc", 0, map[domain.TrackerEventKind]domain.TrackerEventObservation{
		domain.FreeleechEvent:         f.until(24),
		domain.PersonalFreeleechEvent: noneObserved,
	})
	if err != nil {
		t.Fatalf("IngestData: %v", err)
	}
	e := f.only("abc")
	if e.Kind != domain.FreeleechEvent || e.State != domain.ActiveEventState {
		t.Errorf("event = %+v, want an active freeleech", e)
	}
	var points int
	if err := f.db.QueryRow(`SELECT COUNT(*) FROM data_points`).Scan(&points); err != nil || points != 1 {
		t.Errorf("data points = %d, %v; want the payload's point stored too", points, err)
	}
}

func TestIngestWithoutObservationsLeavesEvents(t *testing.T) {
	f := newObservationFixture(t, "abc")
	running := f.create("abc", domain.FreeleechEvent, -1, 24)
	if err := f.ingest("abc", 0, nil); err != nil {
		t.Fatalf("IngestData: %v", err)
	}
	f.assertUntouched(running)
	if got := f.eventNotifications(); got != 0 {
		t.Errorf("notifications = %d, want none: a missing field means not checked", got)
	}
}

// A bad observation refuses the whole payload: no point, no event.
func TestIngestRejectsBadObservation(t *testing.T) {
	f := newObservationFixture(t, "abc")
	err := f.ingest("abc", 0, map[domain.TrackerEventKind]domain.TrackerEventObservation{
		domain.FreeleechEvent: {State: domain.ActiveObserved, EndsAt: &time.Time{}},
	})
	if !errors.Is(err, domain.ErrBadRequest) {
		t.Errorf("IngestData = %v, want ErrBadRequest", err)
	}
	var points int
	if err := f.db.QueryRow(`SELECT COUNT(*) FROM data_points`).Scan(&points); err != nil || points != 0 {
		t.Errorf("data points = %d, %v; want none", points, err)
	}
	if n := f.eventCount(); n != 0 {
		t.Errorf("%d events, want none", n)
	}
}

func TestIngestAnnouncesEventChanges(t *testing.T) {
	f := newObservationFixture(t, "abc")
	ch := f.subscribe()
	if err := f.ingest("abc", 0, map[domain.TrackerEventKind]domain.TrackerEventObservation{domain.FreeleechEvent: f.until(24)}); err != nil {
		t.Fatalf("IngestData: %v", err)
	}
	var trackerEventMsgs []*domain.Event
	for _, ev := range broadcasts(ch) {
		if ev.Type == domain.TrackerEventEvent {
			trackerEventMsgs = append(trackerEventMsgs, ev)
		}
	}
	assertTrackerEventsAnnounced(t, trackerEventMsgs, "abc")
}

// Nothing changed (same end, a discrepancy, a stale payload): no tracker event message.
func TestIngestUnchangedEventsAnnounceNothing(t *testing.T) {
	cases := []struct {
		name   string
		polled float64
		obs    func(f *eventsFixture) domain.TrackerEventObservation
	}{
		{"same end", 0, func(f *eventsFixture) domain.TrackerEventObservation { return f.until(24) }},
		{"earlier end", 0, func(f *eventsFixture) domain.TrackerEventObservation { return f.until(12) }},
		{"none", 0, func(f *eventsFixture) domain.TrackerEventObservation { return noneObserved }},
		{"stale", -3, func(f *eventsFixture) domain.TrackerEventObservation { return f.until(48) }},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			f := newObservationFixture(t, "abc")
			f.create("abc", domain.FreeleechEvent, -10, -2)
			f.create("abc", domain.FreeleechEvent, -1, 24)
			ch := f.subscribe()
			if err := f.ingest("abc", c.polled, map[domain.TrackerEventKind]domain.TrackerEventObservation{domain.FreeleechEvent: c.obs(f)}); err != nil {
				t.Fatalf("IngestData: %v", err)
			}
			for _, ev := range broadcasts(ch) {
				if ev.Type == domain.TrackerEventEvent {
					t.Errorf("broadcast %+v, want no tracker event message", ev)
				}
			}
		})
	}
}

// ---- deduplication ----

// Scraped countdowns drift, so repeated earlier ends for one event raise one notification.
func TestIngestEarlierEndNotifiesOnce(t *testing.T) {
	f := newObservationFixture(t, "abc")
	running := f.create("abc", domain.FreeleechEvent, -5, 24)
	for i, end := range []float64{12, 12 - 37.0/3600, 11.5} {
		if err := f.ingest("abc", -float64(3-i)/60, map[domain.TrackerEventKind]domain.TrackerEventObservation{domain.FreeleechEvent: f.until(end)}); err != nil {
			t.Fatalf("IngestData %d: %v", i, err)
		}
	}
	if got := f.eventNotifications(); got != 1 {
		t.Fatalf("%d notifications, want 1", got)
	}
	f.assertUntouched(running)
	if sent := len(f.shoutrrr.Sent()); sent != 1 {
		t.Errorf("webhook sent %d times, want 1", sent)
	}
}

func TestIngestNoneNotifiesOnce(t *testing.T) {
	f := newObservationFixture(t, "abc")
	running := f.create("abc", domain.FreeleechEvent, -5, 24)
	for i := range 3 {
		if err := f.ingest("abc", -float64(3-i)/60, map[domain.TrackerEventKind]domain.TrackerEventObservation{domain.FreeleechEvent: noneObserved}); err != nil {
			t.Fatalf("IngestData %d: %v", i, err)
		}
	}
	if got := f.eventNotifications(); got != 1 {
		t.Errorf("%d notifications, want 1", got)
	}
	f.assertUntouched(running)
}

// Each type of discrepancy on an event gets its own notification.
func TestIngestDifferentDiscrepanciesNotifySeparately(t *testing.T) {
	f := newObservationFixture(t, "abc")
	f.create("abc", domain.FreeleechEvent, -5, 24)
	if err := f.ingest("abc", -0.1, map[domain.TrackerEventKind]domain.TrackerEventObservation{domain.FreeleechEvent: f.until(12)}); err != nil {
		t.Fatalf("IngestData: %v", err)
	}
	if err := f.ingest("abc", 0, map[domain.TrackerEventKind]domain.TrackerEventObservation{domain.FreeleechEvent: noneObserved}); err != nil {
		t.Fatalf("IngestData: %v", err)
	}
	if got := f.eventNotifications(); got != 2 {
		t.Errorf("%d notifications, want one per type of discrepancy", got)
	}
}

// Each event gets its own notifications.
func TestIngestDiscrepanciesArePerEvent(t *testing.T) {
	f := newObservationFixture(t, "abc")
	f.create("abc", domain.FreeleechEvent, -5, 24)
	f.create("abc", domain.PersonalFreeleechEvent, -5, 24)
	err := f.ingest("abc", 0, map[domain.TrackerEventKind]domain.TrackerEventObservation{
		domain.FreeleechEvent:         noneObserved,
		domain.PersonalFreeleechEvent: noneObserved,
	})
	if err != nil {
		t.Fatalf("IngestData: %v", err)
	}
	if got := f.eventNotifications(); got != 2 {
		t.Errorf("%d notifications, want one per event", got)
	}
}

// Two payloads reporting the same new freeleech at once still make one event.
func TestIngestConcurrentObservationsMakeOneEvent(t *testing.T) {
	f := newObservationFixture(t, "abc")
	f.create("abc", domain.FreeleechEvent, 2, 8)
	var wg sync.WaitGroup
	errs := make([]error, 2)
	for i := range 2 {
		wg.Go(func() {
			errs[i] = f.ingest("abc", -float64(i+1)/60, map[domain.TrackerEventKind]domain.TrackerEventObservation{domain.FreeleechEvent: f.until(6 + float64(i))})
		})
	}
	wg.Wait()
	for i, err := range errs {
		if err != nil {
			t.Errorf("IngestData %d: %v", i, err)
		}
	}
	e := f.only("abc")
	if e.State != domain.ActiveEventState || !e.EndsAt.Equal(f.hours(8)) {
		t.Errorf("event = %+v, want one active event ending at the scheduled end", e)
	}
}

// ---- notification actions ----

func (f *eventsFixture) dispatch(action domain.Action) error {
	f.t.Helper()
	if err := f.dispatcher.Validate(f.ctx, &action); err != nil {
		return err
	}
	return f.dispatcher.Dispatch(f.ctx, &action)
}

func TestSetTrackerEventEndAction(t *testing.T) {
	f := newEventsFixture(t, "abc")
	running := f.create("abc", domain.FreeleechEvent, -5, 24)
	ch := f.subscribe()
	if err := f.dispatch(domain.NewSetTrackerEventEndFunction(running.ID, f.hours(12))); err != nil {
		t.Fatalf("dispatch: %v", err)
	}
	e := f.stored(running.ID)
	f.assertTimes(e, f.hours(-5), f.hours(12))
	if e.State != domain.ActiveEventState {
		t.Errorf("state = %q, want active", e.State)
	}
	assertTrackerEventsAnnounced(t, broadcasts(ch), "abc")
}

// By the time the action is clicked, the observed end may have passed: the event ends then.
func TestSetTrackerEventEndActionInThePast(t *testing.T) {
	f := newEventsFixture(t, "abc")
	running := f.create("abc", domain.FreeleechEvent, -5, 24)
	if err := f.dispatch(domain.NewSetTrackerEventEndFunction(running.ID, f.hours(-1))); err != nil {
		t.Fatalf("dispatch: %v", err)
	}
	e := f.stored(running.ID)
	f.assertTimes(e, f.hours(-5), f.hours(-1))
	if e.State != domain.EndedEventState {
		t.Errorf("state = %q, want ended", e.State)
	}
}

func TestSetTrackerEventEndActionRefusesOverlap(t *testing.T) {
	f := newEventsFixture(t, "abc")
	running := f.create("abc", domain.FreeleechEvent, -5, 4)
	f.create("abc", domain.FreeleechEvent, 8, 12)
	err := f.dispatch(domain.NewSetTrackerEventEndFunction(running.ID, f.hours(10)))
	if !errors.Is(err, domain.ErrTrackerEventOverlap) {
		t.Errorf("dispatch = %v, want ErrTrackerEventOverlap", err)
	}
	f.assertUntouched(running)
}

func TestEndTrackerEventAction(t *testing.T) {
	f := newEventsFixture(t, "abc")
	running := f.create("abc", domain.FreeleechEvent, -5, 24)
	ch := f.subscribe()
	before := time.Now().UTC().Truncate(time.Second)
	if err := f.dispatch(domain.NewEndTrackerEventFunction(running.ID)); err != nil {
		t.Fatalf("dispatch: %v", err)
	}
	after := time.Now().UTC()
	e := f.stored(running.ID)
	if e.State != domain.EndedEventState {
		t.Errorf("state = %q, want ended", e.State)
	}
	if e.EndsAt.Before(before) || e.EndsAt.After(after) || !e.StartsAt.Equal(f.hours(-5)) {
		t.Errorf("event runs %v..%v, want %v..now", e.StartsAt, e.EndsAt, f.hours(-5))
	}
	assertTrackerEventsAnnounced(t, broadcasts(ch), "abc")
}

// Ending never makes an event longer: an overdue event keeps its own end.
func TestEndTrackerEventActionOverdue(t *testing.T) {
	f := newEventsFixture(t, "abc")
	overdue := f.seedEvent("abc", domain.FreeleechEvent, domain.ActiveEventState, -5, -1)
	if err := f.dispatch(domain.NewEndTrackerEventFunction(overdue.ID)); err != nil {
		t.Fatalf("dispatch: %v", err)
	}
	e := f.stored(overdue.ID)
	f.assertTimes(e, f.hours(-5), f.hours(-1))
	if e.State != domain.EndedEventState {
		t.Errorf("state = %q, want ended", e.State)
	}
}

// The notification may be clicked after the event ended anyway: nothing to do.
func TestEndTrackerEventActionAlreadyEnded(t *testing.T) {
	f := newEventsFixture(t, "abc")
	ended := f.create("abc", domain.FreeleechEvent, -5, -1)
	if err := f.dispatch(domain.NewEndTrackerEventFunction(ended.ID)); err != nil {
		t.Fatalf("dispatch: %v", err)
	}
	e := f.stored(ended.ID)
	f.assertTimes(e, f.hours(-5), f.hours(-1))
	if e.State != domain.EndedEventState {
		t.Errorf("state = %q, want ended", e.State)
	}
}

// The event may have been deleted or merged away since the notification was raised.
func TestTrackerEventActionsMissingEvent(t *testing.T) {
	f := newEventsFixture(t, "abc")
	for _, a := range []domain.Action{domain.NewEndTrackerEventFunction(999), domain.NewSetTrackerEventEndFunction(999, f.hours(5))} {
		t.Run(string(a.Target), func(t *testing.T) {
			if err := f.dispatch(a); !errors.Is(err, domain.ErrNotFound) {
				t.Errorf("dispatch = %v, want ErrNotFound", err)
			}
		})
	}
}

func TestTrackerEventActionsRejectBadPayloads(t *testing.T) {
	f := newEventsFixture(t, "abc")
	running := f.create("abc", domain.FreeleechEvent, -5, 24)
	id := strconv.FormatInt(running.ID, 10)
	end := f.hours(12).Format(time.RFC3339)
	cases := []struct {
		name    string
		target  domain.ActionTarget
		payload map[string]string
	}{
		{"unknown target", "extend", map[string]string{"event_id": id, "trigger_events": "true"}},
		{"end without event_id", domain.EndTrackerEvent, map[string]string{"trigger_events": "true"}},
		{"end with a non-numeric event_id", domain.EndTrackerEvent, map[string]string{"event_id": "one", "trigger_events": "true"}},
		{"end without trigger_events", domain.EndTrackerEvent, map[string]string{"event_id": id}},
		{"end with a non-boolean trigger_events", domain.EndTrackerEvent, map[string]string{"event_id": id, "trigger_events": "maybe"}},
		{"set_end without ends_at", domain.SetTrackerEventEnd, map[string]string{"event_id": id, "trigger_events": "true"}},
		{"set_end with a bad ends_at", domain.SetTrackerEventEnd, map[string]string{"event_id": id, "ends_at": "tomorrow", "trigger_events": "true"}},
		{"set_end without trigger_events", domain.SetTrackerEventEnd, map[string]string{"event_id": id, "ends_at": end}},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			a := domain.Action{Type: domain.TrackerEventAction, Target: c.target, Payload: c.payload}
			if err := f.events.Validate(f.ctx, &a); !errors.Is(err, domain.ErrBadAction) {
				t.Errorf("Validate = %v, want ErrBadAction", err)
			}
			if err := f.events.Execute(f.ctx, &a); !errors.Is(err, domain.ErrBadRequest) {
				t.Errorf("Execute = %v, want a bad request", err)
			}
			f.assertUntouched(running)
		})
	}
}

// An end that isn't a valid end for the event is refused like a manual edit.
func TestSetTrackerEventEndActionRejectsInvalidEnd(t *testing.T) {
	cases := []struct {
		name string
		end  func(f *eventsFixture) time.Time
	}{
		{"before the start", func(f *eventsFixture) time.Time { return f.hours(-6) }},
		{"at the start", func(f *eventsFixture) time.Time { return f.hours(-5) }},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			f := newEventsFixture(t, "abc")
			running := f.create("abc", domain.FreeleechEvent, -5, 24)
			if err := f.dispatch(domain.NewSetTrackerEventEndFunction(running.ID, c.end(f))); !errors.Is(err, domain.ErrBadRequest) {
				t.Errorf("dispatch = %v, want ErrBadRequest", err)
			}
			f.assertUntouched(running)
		})
	}
}
