package service

import (
	"context"
	"errors"
	"slices"
	"testing"
	"time"

	"github.com/TrackerSquared/TrackerSquared/internal/domain"
)

// The scheduled check moves events along as the clock passes their start and end: scheduled
// events whose start has passed become active, and unended events whose end has passed become
// ended. Each change is a conditional update, so a change is made once whoever gets there first,
// and every change is announced on the events stream once it has committed. Events on inactive
// trackers still move, so the data stays right.
//
// Check is given the time to check at. Events are created through the service, which works out
// their state from the real clock, so the check times used here sit hours away from both.

// subscribe returns a stream of everything broadcast from now on.
func (f *eventsFixture) subscribe() chan *domain.Event {
	f.t.Helper()
	ch := f.testApp.events.Subscribe()
	f.t.Cleanup(func() { f.testApp.events.Unsubscribe(ch) })
	return ch
}

// broadcasts drains what has been broadcast so far. Broadcasts happen before the call that makes
// them returns, so there's nothing to wait for.
func broadcasts(ch chan *domain.Event) []*domain.Event {
	var got []*domain.Event
	for {
		select {
		case ev := <-ch:
			got = append(got, ev)
		default:
			return got
		}
	}
}

// assertTrackerEventsAnnounced fails unless the broadcasts are tracker event messages naming
// exactly these trackers, one message each, in any order.
func assertTrackerEventsAnnounced(t *testing.T, got []*domain.Event, want ...string) {
	t.Helper()
	named := []string{}
	for _, ev := range got {
		if ev.Type != domain.TrackerEventEvent || len(ev.Trackers) != 1 {
			t.Errorf("broadcast %+v, want a %q message naming one tracker", ev, domain.TrackerEventEvent)
			continue
		}
		named = append(named, ev.Trackers[0])
	}
	want = append([]string{}, want...)
	slices.Sort(named)
	slices.Sort(want)
	if !slices.Equal(named, want) {
		t.Errorf("trackers announced = %q, want %q", named, want)
	}
}

func (f *eventsFixture) check(at float64) {
	f.t.Helper()
	if err := f.events.Check(f.ctx, f.hours(at)); err != nil {
		f.t.Fatalf("Check at %vh: %v", at, err)
	}
}

func (f *eventsFixture) assertState(e *domain.TrackerEvent, want domain.TrackerEventState) {
	f.t.Helper()
	if got := f.stored(e.ID).State; got != want {
		f.t.Errorf("event %d (%v..%v) state = %q, want %q", e.ID, e.StartsAt, e.EndsAt, got, want)
	}
}

// seedEvent stores an event with exactly this state, skipping the service's rules, for states
// the service would never produce on its own.
func (f *eventsFixture) seedEvent(trackerSlug string, kind domain.TrackerEventKind, state domain.TrackerEventState, start, end float64) *domain.TrackerEvent {
	f.t.Helper()
	e := f.event(trackerSlug, kind, start, end)
	e.State = state
	if err := f.repo.Create(f.ctx, e); err != nil {
		f.t.Fatalf("seed %s %s event %v..%v: %v", state, kind, start, end, err)
	}
	return e
}

// hookedEventsRepo runs a function once, straight after the check lists its due events, so a
// test can change the database between the list and the check acting on it.
type hookedEventsRepo struct {
	domain.TrackerEventsRepository
	afterListDueToEnd   func()
	afterListDueToStart func()
	afterGet            func()
}

func (r *hookedEventsRepo) ListDueToEnd(ctx context.Context, now time.Time) ([]*domain.TrackerEvent, error) {
	events, err := r.TrackerEventsRepository.ListDueToEnd(ctx, now)
	if fn := r.afterListDueToEnd; fn != nil {
		r.afterListDueToEnd = nil
		fn()
	}
	return events, err
}

func (r *hookedEventsRepo) ListDueToStart(ctx context.Context, now time.Time) ([]*domain.TrackerEvent, error) {
	events, err := r.TrackerEventsRepository.ListDueToStart(ctx, now)
	if fn := r.afterListDueToStart; fn != nil {
		r.afterListDueToStart = nil
		fn()
	}
	return events, err
}

func (r *hookedEventsRepo) Get(ctx context.Context, id int64) (*domain.TrackerEvent, error) {
	event, err := r.TrackerEventsRepository.Get(ctx, id)
	if fn := r.afterGet; fn != nil {
		r.afterGet = nil
		fn()
	}
	return event, err
}

// hooked returns a service over a hookedEventsRepo, sharing the fixture's database and broker.
func (f *eventsFixture) hooked() (*TrackerEventService, *hookedEventsRepo) {
	repo := &hookedEventsRepo{TrackerEventsRepository: f.repo}
	return NewTrackerEventService(repo, f.trackers, f.transactor, f.testApp.events, f.testApp.evaluator), repo
}

// ---- moving state ----

func TestTrackerEventCheckStartsDueEvents(t *testing.T) {
	f := newEventsFixture(t, "abc")
	due := f.create("abc", domain.FreeleechEvent, 1, 3)
	later := f.create("abc", domain.PersonalFreeleechEvent, 4, 6)

	f.check(2)

	f.assertState(due, domain.ActiveEventState)
	f.assertState(later, domain.ScheduledEventState)
}

func TestTrackerEventCheckEndsOverdueEvents(t *testing.T) {
	f := newEventsFixture(t, "abc")
	overdue := f.create("abc", domain.FreeleechEvent, -1, 1)
	running := f.create("abc", domain.PersonalFreeleechEvent, -1, 4)

	f.check(2)

	f.assertState(overdue, domain.EndedEventState)
	f.assertState(running, domain.ActiveEventState)
}

// An event's start and end are inclusive: at its start time it's running, and at its end time
// it's over.
func TestTrackerEventCheckAtExactTimes(t *testing.T) {
	f := newEventsFixture(t, "abc")
	starting := f.create("abc", domain.FreeleechEvent, 2, 4)
	ending := f.create("abc", domain.PersonalFreeleechEvent, -1, 2)

	f.check(2)

	f.assertState(starting, domain.ActiveEventState)
	f.assertState(ending, domain.EndedEventState)
}

// Only the state moves: the times stay as they were set.
func TestTrackerEventCheckKeepsTimes(t *testing.T) {
	f := newEventsFixture(t, "abc")
	e := f.create("abc", domain.FreeleechEvent, 1, 3)

	f.check(5)

	got := f.stored(e.ID)
	if !got.StartsAt.Equal(e.StartsAt) || !got.EndsAt.Equal(e.EndsAt) || got.Kind != e.Kind || got.TrackerSlug != e.TrackerSlug {
		t.Errorf("stored = %+v, want only the state changed from %+v", got, e)
	}
}

// Ended events are history: the check never touches them.
func TestTrackerEventCheckLeavesEndedEvents(t *testing.T) {
	f := newEventsFixture(t, "abc")
	f.create("abc", domain.FreeleechEvent, -48, -24)
	before := f.snapshotTables("tracker_events")
	ch := f.subscribe()

	f.check(1)

	f.assertTablesUnchanged(before)
	assertTrackerEventsAnnounced(t, broadcasts(ch))
}

func TestTrackerEventCheckWithNoEvents(t *testing.T) {
	f := newEventsFixture(t, "abc")
	ch := f.subscribe()
	f.check(1)
	assertTrackerEventsAnnounced(t, broadcasts(ch))
}

// ---- catch-up after downtime ----

// The first check after the app was off catches up on everything it missed, across trackers and
// kinds, in one run.
func TestTrackerEventCheckCatchesUpAfterDowntime(t *testing.T) {
	f := newEventsFixture(t, "abc", "xyz")
	endedWhileDown := f.create("abc", domain.FreeleechEvent, -1, 2)
	startedWhileDown := f.create("abc", domain.PersonalFreeleechEvent, 3, 48)
	otherTracker := f.create("xyz", domain.FreeleechEvent, 1, 2)
	notYet := f.create("xyz", domain.PersonalFreeleechEvent, 24, 48)

	f.check(12)

	f.assertState(endedWhileDown, domain.EndedEventState)
	f.assertState(startedWhileDown, domain.ActiveEventState)
	f.assertState(otherTracker, domain.EndedEventState)
	f.assertState(notYet, domain.ScheduledEventState)
}

// A scheduled event whose whole window passed while the app was off is over, so it goes
// straight to ended rather than passing through active.
func TestTrackerEventCheckEndsMissedScheduledEvent(t *testing.T) {
	f := newEventsFixture(t, "abc")
	missed := f.create("abc", domain.FreeleechEvent, 1, 2)
	ch := f.subscribe()

	f.check(3)

	f.assertState(missed, domain.EndedEventState)
	assertTrackerEventsAnnounced(t, broadcasts(ch), "abc")
}

// Ends are handled before starts, so when one event ends as the next of the same kind begins,
// both move in the same run instead of the start colliding with the still-active event.
func TestTrackerEventCheckEndsBeforeStarting(t *testing.T) {
	f := newEventsFixture(t, "abc")
	first := f.seedEvent("abc", domain.FreeleechEvent, domain.ActiveEventState, -1, 1)
	next := f.seedEvent("abc", domain.FreeleechEvent, domain.ScheduledEventState, 1.5, 4)

	f.check(2)

	f.assertState(first, domain.EndedEventState)
	f.assertState(next, domain.ActiveEventState)
}

// One event that can't move doesn't stop the rest. It stays as it was, to be tried again on the
// next run.
func TestTrackerEventCheckCarriesOnPastAFailure(t *testing.T) {
	f := newEventsFixture(t, "abc", "xyz")
	f.seedEvent("abc", domain.FreeleechEvent, domain.ActiveEventState, -1, 24)
	stuck := f.seedEvent("abc", domain.FreeleechEvent, domain.ScheduledEventState, 1, 4)
	ending := f.create("xyz", domain.FreeleechEvent, -1, 1)
	starting := f.create("xyz", domain.PersonalFreeleechEvent, 1, 4)

	if err := f.events.Check(f.ctx, f.hours(2)); err != nil {
		t.Errorf("Check = %v, want nil: a failure on one event is not a failed run", err)
	}

	f.assertState(stuck, domain.ScheduledEventState)
	f.assertState(ending, domain.EndedEventState)
	f.assertState(starting, domain.ActiveEventState)
}

// ---- idempotency ----

// Running the check again at the same time finds nothing left to do: no row changes, not even
// updated_at, and nothing is announced.
func TestTrackerEventCheckIsIdempotent(t *testing.T) {
	f := newEventsFixture(t, "abc")
	f.create("abc", domain.FreeleechEvent, -1, 1)
	f.create("abc", domain.PersonalFreeleechEvent, 1, 4)
	f.check(2)
	before := f.snapshotTables("tracker_events")
	ch := f.subscribe()

	f.check(2)
	f.check(2)

	f.assertTablesUnchanged(before)
	assertTrackerEventsAnnounced(t, broadcasts(ch))
}

// An event is started once and ended once, however many checks run over its lifetime.
func TestTrackerEventCheckAnnouncesEachChangeOnce(t *testing.T) {
	f := newEventsFixture(t, "abc")
	e := f.create("abc", domain.FreeleechEvent, 1, 3)
	ch := f.subscribe()

	for _, at := range []float64{0.5, 1.5, 2, 2.5, 3.5, 4, 10} {
		f.check(at)
	}

	f.assertState(e, domain.EndedEventState)
	assertTrackerEventsAnnounced(t, broadcasts(ch), "abc", "abc")
}

// ---- races with manual changes ----

// The user ends an event by hand after the check has listed it as overdue: the manual end
// stands, and the check neither changes it again nor announces it a second time.
func TestTrackerEventCheckAfterManualEnd(t *testing.T) {
	f := newEventsFixture(t, "abc")
	e := f.create("abc", domain.FreeleechEvent, -1, 1)
	endedAt := time.Now().UTC().Truncate(time.Second)
	events, repo := f.hooked()
	repo.afterListDueToEnd = func() {
		if err := f.events.Update(f.ctx, &domain.TrackerEvent{ID: e.ID, Kind: e.Kind, StartsAt: e.StartsAt, EndsAt: endedAt}, false); err != nil {
			t.Fatalf("manual end: %v", err)
		}
	}
	ch := f.subscribe()

	if err := events.Check(f.ctx, f.hours(2)); err != nil {
		t.Fatalf("Check: %v", err)
	}

	got := f.stored(e.ID)
	if got.State != domain.EndedEventState || !got.EndsAt.Equal(endedAt) {
		t.Errorf("stored = %q ending %v, want ended at the manual end %v", got.State, got.EndsAt, endedAt)
	}
	assertTrackerEventsAnnounced(t, broadcasts(ch), "abc")
}

// The user extends an event after the check has listed it as overdue: the check must see the new
// end and leave it running, not end the event that was just extended.
func TestTrackerEventCheckAfterExtension(t *testing.T) {
	f := newEventsFixture(t, "abc")
	e := f.create("abc", domain.FreeleechEvent, -1, 1)
	events, repo := f.hooked()
	repo.afterListDueToEnd = func() {
		if err := f.events.Update(f.ctx, f.edit(e, -1, 24), false); err != nil {
			t.Fatalf("extend: %v", err)
		}
	}
	ch := f.subscribe()

	if err := events.Check(f.ctx, f.hours(2)); err != nil {
		t.Fatalf("Check: %v", err)
	}

	got := f.stored(e.ID)
	if got.State != domain.ActiveEventState || !got.EndsAt.Equal(f.hours(24)) {
		t.Errorf("stored = %q ending %v, want still active, ending %v", got.State, got.EndsAt, f.hours(24))
	}
	assertTrackerEventsAnnounced(t, broadcasts(ch), "abc")
}

// The user moves a scheduled event later after the check has listed it as due to start: it stays
// scheduled.
func TestTrackerEventCheckAfterReschedule(t *testing.T) {
	f := newEventsFixture(t, "abc")
	e := f.create("abc", domain.FreeleechEvent, 1, 3)
	events, repo := f.hooked()
	repo.afterListDueToStart = func() {
		if err := f.events.Update(f.ctx, f.edit(e, 4, 6), false); err != nil {
			t.Fatalf("reschedule: %v", err)
		}
	}

	if err := events.Check(f.ctx, f.hours(2)); err != nil {
		t.Fatalf("Check: %v", err)
	}

	f.assertState(e, domain.ScheduledEventState)
}

// The user deletes an event after the check has listed it: the check skips it without failing,
// and still handles the others.
func TestTrackerEventCheckAfterDelete(t *testing.T) {
	f := newEventsFixture(t, "abc", "xyz")
	deleted := f.create("abc", domain.FreeleechEvent, -1, 1)
	other := f.create("xyz", domain.FreeleechEvent, -1, 1)
	events, repo := f.hooked()
	repo.afterListDueToEnd = func() {
		if err := f.events.Delete(f.ctx, deleted.ID, false); err != nil {
			t.Fatalf("delete: %v", err)
		}
	}
	ch := f.subscribe()

	if err := events.Check(f.ctx, f.hours(2)); err != nil {
		t.Fatalf("Check: %v", err)
	}

	f.assertState(other, domain.EndedEventState)
	if _, err := f.repo.Get(f.ctx, deleted.ID); !errors.Is(err, domain.ErrNotFound) {
		t.Errorf("deleted event Get = %v, want ErrNotFound", err)
	}
	assertTrackerEventsAnnounced(t, broadcasts(ch), "abc", "xyz")
}

// waitResult waits for a call running in another goroutine to finish.
func waitResult(t *testing.T, what string, done <-chan error) error {
	t.Helper()
	select {
	case err := <-done:
		return err
	case <-time.After(10 * time.Second):
		t.Fatalf("%s never finished", what)
		return nil
	}
}

// raceSettle is how long a racing call is given to reach the point where it has to wait for the
// other transaction.
const raceSettle = 100 * time.Millisecond

// The check reaches an event while a manual end of it is part-way through (the update has read
// the event but not yet written). Transactions take turns, so the check waits for the manual end
// to commit, then sees the event already ended and leaves it alone: the manual end stands and is
// announced once.
func TestTrackerEventManualEndRacingCheck(t *testing.T) {
	f := newEventsFixture(t, "abc")
	e := f.create("abc", domain.FreeleechEvent, -1, 1)
	updates, updateRepo := f.hooked()
	checks, checkRepo := f.hooked()
	listed := make(chan struct{})
	checkRepo.afterListDueToEnd = func() { close(listed) }
	checkDone := make(chan error, 1)
	updateRepo.afterGet = func() {
		go func() { checkDone <- checks.Check(f.ctx, f.hours(2)) }()
		<-listed
		time.Sleep(raceSettle)
	}
	ch := f.subscribe()

	endedAt := time.Now().UTC().Truncate(time.Second)
	if err := updates.Update(f.ctx, &domain.TrackerEvent{ID: e.ID, Kind: e.Kind, StartsAt: e.StartsAt, EndsAt: endedAt}, false); err != nil {
		t.Errorf("manual end = %v, want success", err)
	}
	if err := waitResult(t, "Check", checkDone); err != nil {
		t.Errorf("Check = %v, want nil", err)
	}

	got := f.stored(e.ID)
	if got.State != domain.EndedEventState || !got.EndsAt.Equal(endedAt) {
		t.Errorf("stored = %q ending %v, want ended at the manual end %v", got.State, got.EndsAt, endedAt)
	}
	assertTrackerEventsAnnounced(t, broadcasts(ch), "abc")
}

// The user extends an event while the check is part-way through ending it (the check has re-read
// the event but not yet written). Transactions take turns, so the extension waits for the check
// to commit. By then the event is over, and an ended event can't be reopened, so the extension is
// refused and the check's end stands: the check never undoes a committed extension, and an
// extension never resurrects an ended event.
func TestTrackerEventExtensionRacingCheck(t *testing.T) {
	f := newEventsFixture(t, "abc")
	e := f.create("abc", domain.FreeleechEvent, -1, 1)
	checks, checkRepo := f.hooked()
	extendDone := make(chan error, 1)
	checkRepo.afterGet = func() {
		go func() { extendDone <- f.events.Update(f.ctx, f.edit(e, -1, 24), false) }()
		time.Sleep(raceSettle)
	}
	ch := f.subscribe()

	if err := checks.Check(f.ctx, f.hours(2)); err != nil {
		t.Errorf("Check = %v, want nil", err)
	}
	if err := waitResult(t, "extension", extendDone); !errors.Is(err, domain.ErrBadRequest) {
		t.Errorf("extension after the check ended the event = %v, want ErrBadRequest (ended events can't be reopened)", err)
	}

	got := f.stored(e.ID)
	if got.State != domain.EndedEventState || !got.EndsAt.Equal(e.EndsAt) {
		t.Errorf("stored = %q ending %v, want ended by the check at %v", got.State, got.EndsAt, e.EndsAt)
	}
	assertTrackerEventsAnnounced(t, broadcasts(ch), "abc")
}

// ---- inactive trackers ----

// Events on an inactive tracker still move, so the data is right if the tracker comes back.
// (Automations must not fire for them; that's tested with automations in M5.)
func TestTrackerEventCheckMovesInactiveTrackerEvents(t *testing.T) {
	f := newEventsFixture(t)
	f.seedTracker("off", false)
	ending := f.create("off", domain.FreeleechEvent, -1, 1)
	starting := f.create("off", domain.PersonalFreeleechEvent, 1, 4)

	f.check(2)

	f.assertState(ending, domain.EndedEventState)
	f.assertState(starting, domain.ActiveEventState)
}

// The UI still shows an inactive tracker's events, so their changes are still announced.
func TestTrackerEventCheckAnnouncesInactiveTrackerEvents(t *testing.T) {
	f := newEventsFixture(t)
	f.seedTracker("off", false)
	f.create("off", domain.FreeleechEvent, -1, 1)
	ch := f.subscribe()

	f.check(2)

	assertTrackerEventsAnnounced(t, broadcasts(ch), "off")
}

// ---- announcements ----

// Every change the check makes is announced once, naming the event's tracker.
func TestTrackerEventCheckAnnouncesEachChange(t *testing.T) {
	f := newEventsFixture(t, "abc", "xyz")
	f.create("abc", domain.FreeleechEvent, -1, 1)
	f.create("abc", domain.PersonalFreeleechEvent, 1, 4)
	f.create("xyz", domain.FreeleechEvent, -1, 1)
	f.create("xyz", domain.PersonalFreeleechEvent, 24, 48)
	ch := f.subscribe()

	f.check(2)

	assertTrackerEventsAnnounced(t, broadcasts(ch), "abc", "abc", "xyz")
}

// A change that didn't happen isn't announced.
func TestTrackerEventCheckFailureAnnouncesNothing(t *testing.T) {
	f := newEventsFixture(t, "abc")
	f.seedEvent("abc", domain.FreeleechEvent, domain.ActiveEventState, -1, 24)
	f.seedEvent("abc", domain.FreeleechEvent, domain.ScheduledEventState, 1, 4)
	ch := f.subscribe()

	f.check(2)

	assertTrackerEventsAnnounced(t, broadcasts(ch))
}

// Manual writes announce their tracker once they've committed.
func TestTrackerEventManualWritesAnnounce(t *testing.T) {
	f := newEventsFixture(t, "abc")
	ch := f.subscribe()

	e := f.create("abc", domain.FreeleechEvent, 1, 3)
	assertTrackerEventsAnnounced(t, broadcasts(ch), "abc")

	if err := f.events.Update(f.ctx, f.edit(e, 1, 5), false); err != nil {
		t.Fatalf("Update: %v", err)
	}
	assertTrackerEventsAnnounced(t, broadcasts(ch), "abc")

	if err := f.events.Delete(f.ctx, e.ID, false); err != nil {
		t.Fatalf("Delete: %v", err)
	}
	assertTrackerEventsAnnounced(t, broadcasts(ch), "abc")
}

// Manual writes that were refused changed nothing, so they announce nothing.
func TestTrackerEventRefusedManualWritesAnnounceNothing(t *testing.T) {
	f := newEventsFixture(t, "abc")
	e := f.create("abc", domain.FreeleechEvent, 1, 3)
	ch := f.subscribe()

	if err := f.events.Create(f.ctx, f.event("abc", domain.FreeleechEvent, 2, 4), false); err == nil {
		t.Error("overlapping Create succeeded, want a conflict")
	}
	if err := f.events.Create(f.ctx, f.event("abc", "silver", 5, 6), false); err == nil {
		t.Error("invalid Create succeeded, want an error")
	}
	if err := f.events.Update(f.ctx, f.edit(e, 3, 1), false); err == nil {
		t.Error("invalid Update succeeded, want an error")
	}
	if err := f.events.Update(f.ctx, &domain.TrackerEvent{ID: e.ID + 100, Kind: e.Kind, StartsAt: e.StartsAt, EndsAt: e.EndsAt}, false); err == nil {
		t.Error("Update of a missing event succeeded, want not found")
	}
	if err := f.events.Delete(f.ctx, e.ID+100, false); !errors.Is(err, domain.ErrNotFound) {
		t.Errorf("Delete of a missing event = %v, want ErrNotFound", err)
	}

	assertTrackerEventsAnnounced(t, broadcasts(ch))
}

// ---- the job ----

func (a *testApp) trackerEventJobs() []*domain.Job {
	a.t.Helper()
	jobs, err := a.jobs.GetJobs(a.ctx)
	if err != nil {
		a.t.Fatalf("GetJobs: %v", err)
	}
	var out []*domain.Job
	for _, j := range jobs {
		if j.Category == domain.TrackerEventJob {
			out = append(out, j)
		}
	}
	return out
}

// The check is a system job that runs on every scheduler tick, whatever the update-check
// setting, and setting up again never leaves more than one.
func TestSetupSystemJobsAddsOneTrackerEventJob(t *testing.T) {
	for _, willUpdate := range []bool{true, false} {
		a := newTestApp(t)
		a.addJob(&domain.Job{Category: domain.TrackerEventJob, NextRun: baseTime})
		a.addJob(&domain.Job{Category: domain.TrackerEventJob, NextRun: baseTime})

		for i := range 3 {
			before := time.Now().UTC()
			if err := a.jobs.SetupSystemJobs(a.ctx, willUpdate); err != nil {
				t.Fatalf("update checks %v, SetupSystemJobs (call %d): %v", willUpdate, i+1, err)
			}
			jobs := a.trackerEventJobs()
			if len(jobs) != 1 {
				t.Fatalf("update checks %v, call %d: tracker event jobs = %d, want 1", willUpdate, i+1, len(jobs))
			}
			if jobs[0].CooldownSeconds != 0 {
				t.Errorf("update checks %v: cooldown = %d, want 0 (every tick)", willUpdate, jobs[0].CooldownSeconds)
			}
			assertNear(t, "tracker event job next_run", jobs[0].NextRun, before, time.Now().UTC())
		}
	}
}

// Switching update checks on or off doesn't remove the event check.
func TestJobsOnSettingChangeKeepsTrackerEventJob(t *testing.T) {
	a := newTestApp(t)
	off := domain.NewGeneralSettings()
	off.CheckForUpdates = false
	on := domain.NewGeneralSettings()
	on.CheckForUpdates = true
	if err := a.jobs.SetupSystemJobs(a.ctx, false); err != nil {
		t.Fatalf("SetupSystemJobs: %v", err)
	}

	a.jobs.OnSettingChange(a.ctx, off, on)
	if n := len(a.trackerEventJobs()); n != 1 {
		t.Errorf("after switching on: tracker event jobs = %d, want 1", n)
	}
	a.jobs.OnSettingChange(a.ctx, on, off)
	if n := len(a.trackerEventJobs()); n != 1 {
		t.Errorf("after switching off: tracker event jobs = %d, want 1", n)
	}
}

// The scheduler runs the check, and the job stays due so the next tick runs it again.
func TestSchedulerRunsTrackerEventJob(t *testing.T) {
	f := newEventsFixture(t, "abc")
	due := f.seedEvent("abc", domain.FreeleechEvent, domain.ScheduledEventState, -1, 24)
	overdue := f.seedEvent("abc", domain.PersonalFreeleechEvent, domain.ActiveEventState, -24, -1)
	job := f.addJob(&domain.Job{Category: domain.TrackerEventJob, NextRun: baseTime})

	before := time.Now().UTC()
	f.runJobs()

	if !waitFor(t, 5*time.Second, func() bool {
		return f.stored(due.ID).State == domain.ActiveEventState && f.stored(overdue.ID).State == domain.EndedEventState
	}) {
		t.Fatalf("after a run: due = %q, overdue = %q, want active and ended", f.stored(due.ID).State, f.stored(overdue.ID).State)
	}
	got := f.job(job.ID)
	if got == nil {
		t.Fatal("tracker event job was removed after running")
	}
	assertNear(t, "next_run", got.NextRun, before, time.Now().UTC())
	if got.NextRun.After(got.LastRun) {
		t.Errorf("next_run %v is after last_run %v, want due again on the next tick", got.NextRun, got.LastRun)
	}
}
