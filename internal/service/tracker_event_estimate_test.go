package service

import (
	"context"
	"strconv"
	"testing"
	"time"

	"github.com/TrackerSquared/TrackerSquared/internal/domain"
	"github.com/TrackerSquared/TrackerSquared/internal/platform/units"
)

// Some trackers say freeleech is running but not when it ends. Such an event gets an estimated
// end, a window after the poll that saw it:
//   - each sync still seeing it moves the estimate forward, silently and never backwards
//   - the user is asked for the end once, when the event is created
//   - "none" ends the event at the poll, since there's no set end to disagree with
//   - with no more syncs, the event ends when the estimate passes
//   - a set end, from the user or the tracker, replaces the estimate, and estimates never
//     change a set end

var openObserved = domain.TrackerEventObservation{State: domain.ActiveObserved}

// observeWindow is the window eventsFixture.observe passes, in hours.
const observeWindow = 3

func freeleechSeen(obs domain.TrackerEventObservation) map[domain.TrackerEventKind]domain.TrackerEventObservation {
	return map[domain.TrackerEventKind]domain.TrackerEventObservation{domain.FreeleechEvent: obs}
}

// estimated stores an event polled at now+polled hours without an end, last updated then.
func (f *eventsFixture) estimated(trackerSlug string, polled float64) *domain.TrackerEvent {
	f.t.Helper()
	f.observe(trackerSlug, domain.FreeleechEvent, openObserved, polled)
	e, err := f.repo.GetActive(f.ctx, trackerSlug, domain.FreeleechEvent)
	if err != nil {
		f.t.Fatalf("active event for %s: %v", trackerSlug, err)
	}
	if !e.EndsAtEstimated {
		f.t.Fatalf("event = %+v, want an estimated end", e)
	}
	f.setUpdatedAt(e.ID, polled)
	return f.stored(e.ID)
}

// setUpdatedAt backdates an event's last update, as if the sync that wrote it ran then.
func (f *eventsFixture) setUpdatedAt(id int64, h float64) {
	f.t.Helper()
	if _, err := f.db.Exec(`UPDATE tracker_events SET updated_at = ? WHERE id = ?`, f.hours(h).Format(time.DateTime), id); err != nil {
		f.t.Fatalf("set updated_at: %v", err)
	}
}

func (f *eventsFixture) assertEstimated(e *domain.TrackerEvent, want bool) {
	f.t.Helper()
	if e.EndsAtEstimated != want {
		f.t.Errorf("event %d ends_at_estimated = %v, want %v", e.ID, e.EndsAtEstimated, want)
	}
}

// ---- creating ----

func TestApplyObservationWithoutEndCreatesEstimatedEvent(t *testing.T) {
	f := newEventsFixture(t, "abc")
	res := f.observe("abc", domain.FreeleechEvent, openObserved, 0)
	if !res.changed {
		t.Error("changed = false, want a new event")
	}
	e := f.only("abc")
	if e.State != domain.ActiveEventState || e.Kind != domain.FreeleechEvent {
		t.Errorf("event = %s %s, want an active freeleech", e.State, e.Kind)
	}
	f.assertTimes(e, f.hours(0), f.hours(observeWindow))
	f.assertEstimated(e, true)

	n := res.notif
	if n == nil {
		t.Fatal("no notification, want one asking for the end date")
	}
	if n.TrackerSlug == nil || *n.TrackerSlug != "abc" {
		t.Errorf("notification tracker = %v, want abc", n.TrackerSlug)
	}
	id := strconv.FormatInt(e.ID, 10)
	if n.DuplicationKey == nil || *n.DuplicationKey != "tracker_event:"+id+":needs_end" {
		t.Errorf("duplication key = %v, want one for event %s", n.DuplicationKey, id)
	}
	if len(n.Actions) != 1 || n.Actions[0].Link != "/trackers/abc?event="+id {
		t.Errorf("actions = %+v, want one link to the event", n.Actions)
	}
}

func TestApplyObservationWithEndIsNotEstimated(t *testing.T) {
	f := newEventsFixture(t, "abc")
	if res := f.observe("abc", domain.FreeleechEvent, f.until(24), 0); res.notif != nil {
		t.Errorf("notification = %+v, want none: the end is known", res.notif)
	}
	f.assertEstimated(f.only("abc"), false)
}

// A payload so old that its estimate has already passed says nothing about now.
func TestApplyObservationWithoutEndIgnoresOldPoll(t *testing.T) {
	f := newEventsFixture(t, "abc")
	assertNothingHappened(t, f.observe("abc", domain.FreeleechEvent, openObserved, -observeWindow-1))
	if n := f.eventCount(); n != 0 {
		t.Errorf("%d events, want none", n)
	}
}

// ---- moving the estimate ----

func TestApplyObservationWithoutEndMovesEstimate(t *testing.T) {
	f := newEventsFixture(t, "abc")
	first := f.estimated("abc", -2)
	for _, polled := range []float64{-1, 0} {
		res := f.observe("abc", domain.FreeleechEvent, openObserved, polled)
		if !res.changed || res.notif != nil {
			t.Errorf("polled %vh: result = %+v, want changed and no notification", polled, res)
		}
		e := f.only("abc")
		if e.ID != first.ID || e.State != domain.ActiveEventState {
			t.Errorf("polled %vh: event = %+v, want event %d still active", polled, e, first.ID)
		}
		f.assertTimes(e, f.hours(-2), f.hours(polled+observeWindow))
		f.assertEstimated(e, true)
	}
}

func TestApplyObservationWithoutEndNeverMovesEstimateBack(t *testing.T) {
	f := newEventsFixture(t, "abc")
	running := f.estimated("abc", -1)
	assertNothingHappened(t, f.observe("abc", domain.FreeleechEvent, openObserved, -2))
	f.assertUntouched(running)
}

// ---- set ends ----

func TestApplyObservationWithoutEndLeavesSetEnd(t *testing.T) {
	cases := []struct {
		name string
		end  float64
	}{
		{"set end after the estimate", 48},
		{"set end before the estimate", 1},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			f := newEventsFixture(t, "abc")
			running := f.create("abc", domain.FreeleechEvent, -1, c.end)
			assertNothingHappened(t, f.observe("abc", domain.FreeleechEvent, openObserved, 0))
			f.assertUntouched(running)
			f.assertEstimated(f.stored(running.ID), false)
		})
	}
}

// An end from the tracker replaces the estimate, whichever is later, without a discrepancy.
func TestApplyObservationEndReplacesEstimate(t *testing.T) {
	for _, end := range []float64{1, observeWindow, 48} {
		t.Run(strconv.FormatFloat(end, 'f', -1, 64)+"h", func(t *testing.T) {
			f := newEventsFixture(t, "abc")
			running := f.estimated("abc", 0)
			res := f.observe("abc", domain.FreeleechEvent, f.until(end), 0)
			if !res.changed || res.notif != nil {
				t.Errorf("result = %+v, want changed and no notification", res)
			}
			e := f.only("abc")
			if e.ID != running.ID || e.State != domain.ActiveEventState {
				t.Errorf("event = %+v, want event %d still active", e, running.ID)
			}
			f.assertTimes(e, f.hours(0), f.hours(end))
			f.assertEstimated(e, false)
		})
	}
}

// Every way the user edits an event sets its end, and later syncs leave it alone.
func TestUserEditSetsEstimatedEnd(t *testing.T) {
	cases := []struct {
		name string
		edit func(f *eventsFixture, e *domain.TrackerEvent) error
	}{
		{"edit", func(f *eventsFixture, e *domain.TrackerEvent) error {
			return f.events.Update(f.ctx, f.edit(e, -1, 48), false)
		}},
		{"edit asking to keep it estimated", func(f *eventsFixture, e *domain.TrackerEvent) error {
			edited := f.edit(e, -1, 48)
			edited.EndsAtEstimated = true
			return f.events.Update(f.ctx, edited, false)
		}},
		{"set end action", func(f *eventsFixture, e *domain.TrackerEvent) error {
			action := domain.NewSetTrackerEventEndFunction(e.ID, f.hours(48))
			return f.events.Execute(f.ctx, &action)
		}},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			f := newEventsFixture(t, "abc")
			running := f.estimated("abc", -1)
			if err := c.edit(f, running); err != nil {
				t.Fatalf("edit: %v", err)
			}
			assertNothingHappened(t, f.observe("abc", domain.FreeleechEvent, openObserved, 0))
			e := f.only("abc")
			f.assertTimes(e, f.hours(-1), f.hours(48))
			f.assertEstimated(e, false)
		})
	}
}

// Freeleech outlasting a set end is a new event, and the user is asked again.
func TestApplyObservationWithoutEndAfterSetEndPassed(t *testing.T) {
	f := newEventsFixture(t, "abc")
	ended := f.create("abc", domain.FreeleechEvent, -10, -1)
	res := f.observe("abc", domain.FreeleechEvent, openObserved, 0)
	if !res.changed || res.notif == nil {
		t.Errorf("result = %+v, want a new event and a notification", res)
	}
	if n := f.eventCount(); n != 2 {
		t.Errorf("%d events, want the ended one and a new one", n)
	}
	f.assertUntouched(ended)
}

// ---- scheduled events ----

// The user has already said when a scheduled event ends, so there's nothing to ask.
func TestApplyObservationWithoutEndMergesScheduled(t *testing.T) {
	for _, c := range []struct {
		name string
		end  float64
	}{
		{"ending after the estimate", 48},
		{"ending before the estimate", 2.5},
	} {
		t.Run(c.name, func(t *testing.T) {
			f := newEventsFixture(t, "abc")
			scheduled := f.create("abc", domain.FreeleechEvent, 2, c.end)
			res := f.observe("abc", domain.FreeleechEvent, openObserved, 0)
			if !res.changed || res.notif != nil {
				t.Errorf("result = %+v, want changed and no notification", res)
			}
			e := f.only("abc")
			if e.ID != scheduled.ID || e.State != domain.ActiveEventState {
				t.Errorf("event = %+v, want scheduled event %d, now active", e, scheduled.ID)
			}
			f.assertTimes(e, f.hours(0), f.hours(c.end))
			f.assertEstimated(e, false)
		})
	}
}

// An estimate that grows into a scheduled event takes its set end.
func TestApplyObservationEstimateGrowsIntoScheduled(t *testing.T) {
	f := newEventsFixture(t, "abc")
	running := f.estimated("abc", -2)
	f.create("abc", domain.FreeleechEvent, 2, 48)
	res := f.observe("abc", domain.FreeleechEvent, openObserved, 0)
	if !res.changed || res.notif != nil {
		t.Errorf("result = %+v, want changed and no notification", res)
	}
	e := f.only("abc")
	if e.ID != running.ID || e.State != domain.ActiveEventState {
		t.Errorf("event = %+v, want running event %d", e, running.ID)
	}
	f.assertTimes(e, f.hours(-2), f.hours(48))
	f.assertEstimated(e, false)
}

// ---- ending ----

func TestApplyObservationNoneEndsEstimatedEvent(t *testing.T) {
	f := newEventsFixture(t, "abc")
	running := f.estimated("abc", -2)
	res := f.observe("abc", domain.FreeleechEvent, noneObserved, -1)
	if !res.changed || res.notif != nil {
		t.Errorf("result = %+v, want changed and no notification", res)
	}
	e := f.stored(running.ID)
	if e.State != domain.EndedEventState {
		t.Errorf("state = %q, want ended", e.State)
	}
	f.assertTimes(e, f.hours(-2), f.hours(-1))
	f.assertEstimated(e, false)
}

// A browser's clock can run ahead of the server's. The event still ends, no later than now.
func TestApplyObservationNoneFromFastClockEndsEvent(t *testing.T) {
	f := newEventsFixture(t, "abc")
	running := f.estimated("abc", -2)
	f.observe("abc", domain.FreeleechEvent, noneObserved, 0.1)
	e := f.stored(running.ID)
	if e.State != domain.EndedEventState || e.EndsAt.After(time.Now()) {
		t.Errorf("event = %+v, want ended no later than now", e)
	}
}

// "None" polled before the event was last seen running is old news.
func TestApplyObservationOldNoneLeavesEstimatedEvent(t *testing.T) {
	for _, polled := range []float64{-3, -2, -1.5} {
		t.Run(strconv.FormatFloat(polled, 'f', -1, 64)+"h", func(t *testing.T) {
			f := newEventsFixture(t, "abc")
			running := f.estimated("abc", -2)
			f.observe("abc", domain.FreeleechEvent, openObserved, -1)
			f.setUpdatedAt(running.ID, -1)
			before := f.stored(running.ID)
			assertNothingHappened(t, f.observe("abc", domain.FreeleechEvent, noneObserved, polled))
			f.assertUntouched(before)
		})
	}
}

// A cached "running" polled before the event ended doesn't bring it back.
func TestApplyObservationWithoutEndStaleAfterNone(t *testing.T) {
	f := newEventsFixture(t, "abc")
	f.estimated("abc", -2)
	f.observe("abc", domain.FreeleechEvent, noneObserved, -1)
	assertNothingHappened(t, f.observe("abc", domain.FreeleechEvent, openObserved, -1.5))
	if n := f.eventCount(); n != 1 {
		t.Errorf("%d events, want only the ended one", n)
	}
}

func TestCheckEndsEstimatedEventOnlyAfterItsWindow(t *testing.T) {
	f := newEventsFixture(t, "abc")
	running := f.estimated("abc", 0)
	f.check(observeWindow - 0.5)
	f.assertState(running, domain.ActiveEventState)
	f.check(observeWindow)
	f.assertState(running, domain.EndedEventState)
}

// ---- through ingestion ----

func (a *testApp) ingestFrom(source domain.DataSource, trackerSlug string, polled time.Time, obs domain.TrackerEventObservation) {
	a.t.Helper()
	upload := int64(1000)
	err := a.ingestion.IngestData(a.ctx, &domain.TrackerData{
		DataSource:    source,
		PolledAt:      polled,
		Upload:        (*units.ByteSize)(&upload),
		TrackerEvents: freeleechSeen(obs),
	}, a.mustTracker(trackerSlug))
	if err != nil {
		a.t.Fatalf("IngestData from %s at %v: %v", source, polled, err)
	}
}

// The window follows the source: scheduled syncs may be missed as often as the stale warning
// allows, but at least once, since a sync's random delay alone can outlast one interval.
func TestIngestEstimateWindow(t *testing.T) {
	cases := []struct {
		name      string
		source    domain.DataSource
		frequency int64
		failures  int
		want      time.Duration
	}{
		{"api, default failure count", domain.APISource, 7200, 3, 6 * time.Hour},
		{"qui", domain.QuiSource, 7200, 3, 6 * time.Hour},
		{"api syncing no more often than the minimum", domain.APISource, 60, 3, 3 * time.Hour},
		{"higher failure count", domain.APISource, 7200, 5, 10 * time.Hour},
		{"failure count of 1", domain.APISource, 7200, 1, 4 * time.Hour},
		{"failure count of 0", domain.APISource, 7200, 0, 4 * time.Hour},
		{"userscript", domain.UserscriptSource, 7200, 3, 30 * time.Hour},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			f := newEventsFixture(t, "abc")
			f.seedSource("abc", c.source, c.frequency)
			if err := f.settings.UpdateGeneralSettings(f.ctx, &domain.GeneralSettings{
				UserscriptWarningTime:  units.GetDuration(30 * time.Hour),
				APIFailureCountWarning: c.failures,
			}); err != nil {
				t.Fatalf("UpdateGeneralSettings: %v", err)
			}
			f.ingestFrom(c.source, "abc", f.now, openObserved)
			f.assertTimes(f.only("abc"), f.now, f.now.Add(c.want))
		})
	}
}

// The user is asked once per event, even if they delete the notification.
func TestIngestAsksForEndOnce(t *testing.T) {
	f := newObservationFixture(t, "abc")
	f.ingestFrom(domain.UserscriptSource, "abc", f.hours(-3), openObserved)
	f.ingestFrom(domain.UserscriptSource, "abc", f.hours(-2), openObserved)
	if n := f.eventNotifications(); n != 1 {
		t.Fatalf("notifications after two syncs = %d, want 1", n)
	}
	if n := len(f.shoutrrr.Sent()); n != 1 {
		t.Errorf("sent to webhooks %d times, want 1", n)
	}
	if _, err := f.db.Exec(`DELETE FROM notifications`); err != nil {
		t.Fatalf("delete notifications: %v", err)
	}
	f.ingestFrom(domain.UserscriptSource, "abc", f.hours(-1), openObserved)
	if n := f.eventNotifications(); n != 0 {
		t.Errorf("notifications after deleting it = %d, want none", n)
	}
}

// Automations see one start and one end, however many syncs move the estimate between them.
func TestIngestEstimatedEventFiresStartAndEndOnce(t *testing.T) {
	a := newTestApp(t, withRecordingDispatcher())
	a.seedTracker("abc", true)
	a.seedSource("abc", domain.APISource, 3600)
	started := a.addAutomationFor("abc", startedTrigger, 0)
	ended := a.addAutomationFor("abc", endedTrigger, 0)
	now := nowSecond()
	assertFired := func(when string, wantStarted, wantEnded int) {
		t.Helper()
		if s, e := a.firedBy(started), a.firedBy(ended); s != wantStarted || e != wantEnded {
			t.Errorf("%s: started fired %d and ended %d times, want %d and %d", when, s, e, wantStarted, wantEnded)
		}
	}

	a.ingestFrom(domain.APISource, "abc", at(now, -2), openObserved)
	assertFired("first sync", 1, 0)
	a.ingestFrom(domain.APISource, "abc", at(now, -1), openObserved)
	assertFired("second sync", 1, 0)

	if _, err := a.db.ExecContext(context.Background(), `UPDATE tracker_events SET updated_at = ?`, at(now, -1).Format(time.DateTime)); err != nil {
		t.Fatalf("backdate event: %v", err)
	}
	a.ingestFrom(domain.APISource, "abc", now, noneObserved)
	assertFired("no longer running", 1, 1)
	a.checkEvents(at(now, 10))
	assertFired("scheduled check", 1, 1)
}

// When contact is lost, the scheduled check ends the event and automations hear about it once.
func TestIngestEstimatedEventTimesOut(t *testing.T) {
	a := newTestApp(t, withRecordingDispatcher())
	a.seedTracker("abc", true)
	a.seedSource("abc", domain.APISource, 3600)
	ended := a.addAutomationFor("abc", endedTrigger, 0)
	now := nowSecond()
	a.ingestFrom(domain.APISource, "abc", now, openObserved)

	a.checkEvents(at(now, 2.5))
	if n := a.firedBy(ended); n != 0 {
		t.Errorf("ended fired %d times after two missed syncs, want 0", n)
	}
	a.checkEvents(at(now, 3))
	a.checkEvents(at(now, 4))
	if n := a.firedBy(ended); n != 1 {
		t.Errorf("ended fired %d times after the window, want 1", n)
	}
}
