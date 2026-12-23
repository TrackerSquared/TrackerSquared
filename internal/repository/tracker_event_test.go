package repository

import (
	"context"
	"errors"
	"slices"
	"testing"
	"time"

	"github.com/TrackerSquared/TrackerSquared/internal/domain"
)

type eventsFixture struct {
	t    *testing.T
	ctx  context.Context
	repo *TrackerEventRepository
}

func newEventsFixture(t *testing.T, trackerSlugs ...string) *eventsFixture {
	t.Helper()
	db := newTestDB(t)
	for _, slug := range trackerSlugs {
		seedTracker(t, db, slug, true)
	}
	return &eventsFixture{t: t, ctx: context.Background(), repo: NewTrackerEventRepository(db)}
}

// hourAt is baseTime plus h hours.
func hourAt(h float64) time.Time {
	return baseTime.Add(time.Duration(h * float64(time.Hour)))
}

// create stores an event running from hour start to hour end (relative to baseTime).
func (f *eventsFixture) create(trackerSlug string, kind domain.TrackerEventKind, state domain.TrackerEventState, start, end float64) *domain.TrackerEvent {
	f.t.Helper()
	e := &domain.TrackerEvent{TrackerSlug: trackerSlug, Kind: kind, State: state, StartsAt: hourAt(start), EndsAt: hourAt(end)}
	if err := f.repo.Create(f.ctx, e); err != nil {
		f.t.Fatalf("create %s %s event %v-%v: %v", kind, state, start, end, err)
	}
	return e
}

func (f *eventsFixture) get(id int64) *domain.TrackerEvent {
	f.t.Helper()
	e, err := f.repo.Get(f.ctx, id)
	if err != nil {
		f.t.Fatalf("Get %d: %v", id, err)
	}
	return e
}

func eventIDs(events []*domain.TrackerEvent) []int64 {
	ids := []int64{}
	for _, e := range events {
		ids = append(ids, e.ID)
	}
	return ids
}

func sortedIDs(events []*domain.TrackerEvent) []int64 {
	ids := eventIDs(events)
	slices.Sort(ids)
	return ids
}

func ids(events ...*domain.TrackerEvent) []int64 {
	out := []int64{}
	for _, e := range events {
		out = append(out, e.ID)
	}
	slices.Sort(out)
	return out
}

// ---- create and get ----

func TestTrackerEventCreateAndGet(t *testing.T) {
	f := newEventsFixture(t, "abc")
	before := time.Now().UTC().Truncate(time.Second)
	e := f.create("abc", domain.FreeleechEvent, domain.ActiveEventState, 0, 24)
	if e.ID == 0 {
		t.Fatalf("Create left ID unset")
	}
	if e.CreatedAt.Before(before) || e.UpdatedAt.Before(before) {
		t.Errorf("created_at = %v, updated_at = %v, want them set to now", e.CreatedAt, e.UpdatedAt)
	}

	got := f.get(e.ID)
	if got.TrackerSlug != "abc" || got.Kind != domain.FreeleechEvent || got.State != domain.ActiveEventState {
		t.Errorf("stored = %+v, want tracker abc, freeleech, active", got)
	}
	if !got.StartsAt.Equal(hourAt(0)) || !got.EndsAt.Equal(hourAt(24)) {
		t.Errorf("stored times = %v to %v, want %v to %v", got.StartsAt, got.EndsAt, hourAt(0), hourAt(24))
	}
	if got.CreatedAt.IsZero() || got.UpdatedAt.IsZero() {
		t.Errorf("stored created_at/updated_at = %v/%v, want both set", got.CreatedAt, got.UpdatedAt)
	}
}

// Times given in another zone are stored as the same instant.
func TestTrackerEventCreateKeepsTheInstant(t *testing.T) {
	f := newEventsFixture(t, "abc")
	zone := time.FixedZone("UTC+2", 2*60*60)
	start := time.Date(2026, 1, 1, 14, 0, 0, 0, zone) // 12:00 UTC
	e := &domain.TrackerEvent{TrackerSlug: "abc", Kind: domain.FreeleechEvent, State: domain.ScheduledEventState, StartsAt: start, EndsAt: start.Add(time.Hour)}
	if err := f.repo.Create(f.ctx, e); err != nil {
		t.Fatalf("Create: %v", err)
	}
	got := f.get(e.ID)
	if !got.StartsAt.Equal(baseTime) || !got.EndsAt.Equal(baseTime.Add(time.Hour)) {
		t.Errorf("stored times = %v to %v, want %v to %v", got.StartsAt, got.EndsAt, baseTime, baseTime.Add(time.Hour))
	}
}

func TestTrackerEventCreateForUnknownTracker(t *testing.T) {
	f := newEventsFixture(t)
	e := &domain.TrackerEvent{TrackerSlug: "nope", Kind: domain.FreeleechEvent, State: domain.ActiveEventState, StartsAt: hourAt(0), EndsAt: hourAt(1)}
	if err := f.repo.Create(f.ctx, e); !errors.Is(err, domain.ErrTrackerNotFound) {
		t.Errorf("Create for unknown tracker = %v, want ErrTrackerNotFound", err)
	}
}

func TestTrackerEventGetMissing(t *testing.T) {
	f := newEventsFixture(t)
	if _, err := f.repo.Get(f.ctx, 42); !errors.Is(err, domain.ErrNotFound) {
		t.Errorf("Get missing = %v, want ErrNotFound", err)
	}
}

// ---- one active event per tracker and kind ----

func TestTrackerEventOneActivePerTrackerAndKind(t *testing.T) {
	f := newEventsFixture(t, "abc", "def")
	f.create("abc", domain.FreeleechEvent, domain.ActiveEventState, 0, 24)

	second := &domain.TrackerEvent{TrackerSlug: "abc", Kind: domain.FreeleechEvent, State: domain.ActiveEventState, StartsAt: hourAt(1), EndsAt: hourAt(2)}
	if err := f.repo.Create(f.ctx, second); !errors.Is(err, domain.ErrConstraintConflict) {
		t.Errorf("second active freeleech on abc = %v, want ErrConstraintConflict", err)
	}

	// Other kinds, other trackers and non-active states are all allowed alongside it.
	f.create("abc", domain.PersonalFreeleechEvent, domain.ActiveEventState, 0, 24)
	f.create("def", domain.FreeleechEvent, domain.ActiveEventState, 0, 24)
	f.create("abc", domain.FreeleechEvent, domain.ScheduledEventState, 48, 72)
	f.create("abc", domain.FreeleechEvent, domain.ScheduledEventState, 96, 120)
	f.create("abc", domain.FreeleechEvent, domain.EndedEventState, -48, -24)
	f.create("abc", domain.FreeleechEvent, domain.EndedEventState, -96, -72)
}

func TestTrackerEventGetActive(t *testing.T) {
	f := newEventsFixture(t, "abc", "def")
	f.create("abc", domain.FreeleechEvent, domain.EndedEventState, -48, -24)
	f.create("abc", domain.FreeleechEvent, domain.ScheduledEventState, 48, 72)
	f.create("abc", domain.PersonalFreeleechEvent, domain.ActiveEventState, 0, 24)
	f.create("def", domain.FreeleechEvent, domain.ActiveEventState, 0, 24)

	if _, err := f.repo.GetActive(f.ctx, "abc", domain.FreeleechEvent); !errors.Is(err, domain.ErrNotFound) {
		t.Errorf("GetActive with no active freeleech on abc = %v, want ErrNotFound", err)
	}

	active := f.create("abc", domain.FreeleechEvent, domain.ActiveEventState, 0, 24)
	got, err := f.repo.GetActive(f.ctx, "abc", domain.FreeleechEvent)
	if err != nil {
		t.Fatalf("GetActive: %v", err)
	}
	if got.ID != active.ID {
		t.Errorf("GetActive = event %d, want %d", got.ID, active.ID)
	}
}

// GetLatestEnded returns the ended event of a tracker and kind that ended last, whatever order
// the events were stored in.
func TestTrackerEventGetLatestEnded(t *testing.T) {
	f := newEventsFixture(t, "abc", "def")
	f.create("abc", domain.FreeleechEvent, domain.ActiveEventState, 0, 24)
	f.create("abc", domain.FreeleechEvent, domain.ScheduledEventState, 48, 72)
	f.create("abc", domain.PersonalFreeleechEvent, domain.EndedEventState, -12, -1)
	f.create("def", domain.FreeleechEvent, domain.EndedEventState, -12, -1)

	if _, err := f.repo.GetLatestEnded(f.ctx, "abc", domain.FreeleechEvent); !errors.Is(err, domain.ErrNotFound) {
		t.Errorf("GetLatestEnded with no ended freeleech on abc = %v, want ErrNotFound", err)
	}

	latest := f.create("abc", domain.FreeleechEvent, domain.EndedEventState, -10, -2)
	f.create("abc", domain.FreeleechEvent, domain.EndedEventState, -48, -24)
	got, err := f.repo.GetLatestEnded(f.ctx, "abc", domain.FreeleechEvent)
	if err != nil {
		t.Fatalf("GetLatestEnded: %v", err)
	}
	if got.ID != latest.ID {
		t.Errorf("GetLatestEnded = event %d, want %d", got.ID, latest.ID)
	}
}

// ---- listing ----

// List and ListByTracker return every event running at any point in [from, to], boundaries included.
func TestTrackerEventListByRange(t *testing.T) {
	f := newEventsFixture(t, "abc", "def")
	// window is hours 10 to 20
	before := f.create("abc", domain.FreeleechEvent, domain.EndedEventState, 0, 5)
	touchesStart := f.create("abc", domain.PersonalFreeleechEvent, domain.EndedEventState, 5, 10)
	runsIntoWindow := f.create("abc", domain.FreeleechEvent, domain.EndedEventState, 8, 12)
	inside := f.create("abc", domain.PersonalFreeleechEvent, domain.ActiveEventState, 12, 14)
	spansWindow := f.create("def", domain.FreeleechEvent, domain.ActiveEventState, 5, 30)
	runsOutOfWindow := f.create("abc", domain.FreeleechEvent, domain.ScheduledEventState, 18, 25)
	touchesEnd := f.create("abc", domain.FreeleechEvent, domain.ScheduledEventState, 20, 22)
	after := f.create("abc", domain.FreeleechEvent, domain.ScheduledEventState, 30, 40)

	from, to := hourAt(10), hourAt(20)
	all, err := f.repo.List(f.ctx, &from, &to)
	if err != nil {
		t.Fatalf("List: %v", err)
	}
	want := ids(touchesStart, runsIntoWindow, inside, spansWindow, runsOutOfWindow, touchesEnd)
	if got := sortedIDs(all); !slices.Equal(got, want) {
		t.Errorf("List(10, 20) = %v, want %v (not %d before or %d after)", got, want, before.ID, after.ID)
	}

	mine, err := f.repo.ListByTracker(f.ctx, "abc", &from, &to)
	if err != nil {
		t.Fatalf("ListByTracker: %v", err)
	}
	want = ids(touchesStart, runsIntoWindow, inside, runsOutOfWindow, touchesEnd)
	if got := sortedIDs(mine); !slices.Equal(got, want) {
		t.Errorf("ListByTracker(abc, 10, 20) = %v, want %v", got, want)
	}
}

// A missing or zero bound leaves that side of the range open.
func TestTrackerEventListOpenBounds(t *testing.T) {
	f := newEventsFixture(t, "abc")
	early := f.create("abc", domain.FreeleechEvent, domain.EndedEventState, 0, 5)
	late := f.create("abc", domain.FreeleechEvent, domain.ScheduledEventState, 30, 40)

	all, err := f.repo.List(f.ctx, nil, nil)
	if err != nil {
		t.Fatalf("List: %v", err)
	}
	if got := sortedIDs(all); !slices.Equal(got, ids(early, late)) {
		t.Errorf("List(nil, nil) = %v, want both", got)
	}

	from := hourAt(10)
	fromOnly, err := f.repo.ListByTracker(f.ctx, "abc", &from, nil)
	if err != nil {
		t.Fatalf("ListByTracker: %v", err)
	}
	if got := sortedIDs(fromOnly); !slices.Equal(got, ids(late)) {
		t.Errorf("ListByTracker(from 10) = %v, want only the late event", got)
	}

	to := hourAt(10)
	toOnly, err := f.repo.ListByTracker(f.ctx, "abc", nil, &to)
	if err != nil {
		t.Fatalf("ListByTracker: %v", err)
	}
	if got := sortedIDs(toOnly); !slices.Equal(got, ids(early)) {
		t.Errorf("ListByTracker(to 10) = %v, want only the early event", got)
	}

	zero := time.Time{}
	zeros, err := f.repo.List(f.ctx, &zero, &zero)
	if err != nil {
		t.Fatalf("List: %v", err)
	}
	if got := sortedIDs(zeros); !slices.Equal(got, ids(early, late)) {
		t.Errorf("List(zero, zero) = %v, want both", got)
	}
}

// Lists are newest first.
func TestTrackerEventListOrder(t *testing.T) {
	f := newEventsFixture(t, "abc")
	middle := f.create("abc", domain.FreeleechEvent, domain.EndedEventState, 10, 15)
	newest := f.create("abc", domain.FreeleechEvent, domain.ScheduledEventState, 30, 40)
	oldest := f.create("abc", domain.FreeleechEvent, domain.EndedEventState, 0, 5)

	all, err := f.repo.ListByTracker(f.ctx, "abc", nil, nil)
	if err != nil {
		t.Fatalf("ListByTracker: %v", err)
	}
	want := []int64{newest.ID, middle.ID, oldest.ID}
	if got := eventIDs(all); !slices.Equal(got, want) {
		t.Errorf("ListByTracker order = %v, want newest first %v", got, want)
	}
}

// An empty result is an empty list, not nil, so it encodes as [] for the API.
func TestTrackerEventListEmpty(t *testing.T) {
	f := newEventsFixture(t, "abc")
	all, err := f.repo.List(f.ctx, nil, nil)
	if err != nil {
		t.Fatalf("List: %v", err)
	}
	if all == nil || len(all) != 0 {
		t.Errorf("List on no events = %#v, want an empty non-nil slice", all)
	}
	mine, err := f.repo.ListByTracker(f.ctx, "abc", nil, nil)
	if err != nil {
		t.Fatalf("ListByTracker: %v", err)
	}
	if mine == nil || len(mine) != 0 {
		t.Errorf("ListByTracker on no events = %#v, want an empty non-nil slice", mine)
	}
}

func TestTrackerEventListByState(t *testing.T) {
	f := newEventsFixture(t, "abc", "def")
	f.create("abc", domain.FreeleechEvent, domain.EndedEventState, -48, -24)
	f.create("abc", domain.FreeleechEvent, domain.ScheduledEventState, 48, 72)
	a := f.create("abc", domain.FreeleechEvent, domain.ActiveEventState, 0, 24)
	b := f.create("abc", domain.PersonalFreeleechEvent, domain.ActiveEventState, 0, 12)
	c := f.create("def", domain.FreeleechEvent, domain.ActiveEventState, -1, 6)

	active, err := f.repo.ListByState(f.ctx, domain.ActiveEventState)
	if err != nil {
		t.Fatalf("ListByState: %v", err)
	}
	if got := sortedIDs(active); !slices.Equal(got, ids(a, b, c)) {
		t.Errorf("ListByState(active) = %v, want %v", got, ids(a, b, c))
	}
}

// ListMergeable finds the unended events of a kind on a tracker that overlap or touch a range.
func TestTrackerEventListMergeable(t *testing.T) {
	f := newEventsFixture(t, "abc", "def")
	// range is hours 10 to 20
	f.create("abc", domain.FreeleechEvent, domain.EndedEventState, 8, 12)          // ended
	f.create("abc", domain.PersonalFreeleechEvent, domain.ActiveEventState, 8, 12) // other kind
	f.create("def", domain.FreeleechEvent, domain.ActiveEventState, 8, 12)         // other tracker
	f.create("abc", domain.FreeleechEvent, domain.ScheduledEventState, 21, 25)     // gap after
	f.create("abc", domain.FreeleechEvent, domain.ScheduledEventState, 9.5, 9.75)  // gap before
	touchesStart := f.create("abc", domain.FreeleechEvent, domain.ActiveEventState, 5, 10)
	inside := f.create("abc", domain.FreeleechEvent, domain.ScheduledEventState, 12, 14)
	touchesEnd := f.create("abc", domain.FreeleechEvent, domain.ScheduledEventState, 20, 21)

	got, err := f.repo.ListMergeable(f.ctx, "abc", domain.FreeleechEvent, hourAt(10), hourAt(20))
	if err != nil {
		t.Fatalf("ListMergeable: %v", err)
	}
	want := ids(touchesStart, inside, touchesEnd)
	if g := sortedIDs(got); !slices.Equal(g, want) {
		t.Errorf("ListMergeable(abc, freeleech, 10, 20) = %v, want %v", g, want)
	}
}

// A range lying wholly inside an event still finds it.
func TestTrackerEventListMergeableInsideEvent(t *testing.T) {
	f := newEventsFixture(t, "abc")
	long := f.create("abc", domain.FreeleechEvent, domain.ActiveEventState, 0, 48)
	got, err := f.repo.ListMergeable(f.ctx, "abc", domain.FreeleechEvent, hourAt(10), hourAt(20))
	if err != nil {
		t.Fatalf("ListMergeable: %v", err)
	}
	if g := sortedIDs(got); !slices.Equal(g, ids(long)) {
		t.Errorf("ListMergeable inside a long event = %v, want %v", g, ids(long))
	}
}

// ---- sweep queries ----

// Due to start: scheduled, start reached, end not yet reached.
func TestTrackerEventListDueToStart(t *testing.T) {
	f := newEventsFixture(t, "abc", "def")
	now := hourAt(10)
	due := f.create("abc", domain.FreeleechEvent, domain.ScheduledEventState, 5, 20)
	dueAtBoundary := f.create("def", domain.FreeleechEvent, domain.ScheduledEventState, 10, 20)
	f.create("abc", domain.PersonalFreeleechEvent, domain.ScheduledEventState, 11, 20) // not started
	f.create("abc", domain.FreeleechEvent, domain.ScheduledEventState, 2, 10)          // already over: due to end instead
	f.create("def", domain.PersonalFreeleechEvent, domain.ActiveEventState, 5, 20)     // already active
	f.create("abc", domain.FreeleechEvent, domain.EndedEventState, 0, 4)               // ended

	got, err := f.repo.ListDueToStart(f.ctx, now)
	if err != nil {
		t.Fatalf("ListDueToStart: %v", err)
	}
	if g := sortedIDs(got); !slices.Equal(g, ids(due, dueAtBoundary)) {
		t.Errorf("ListDueToStart(10) = %v, want %v", g, ids(due, dueAtBoundary))
	}
}

// Due to end: scheduled or active, end reached. A scheduled event whose whole window passed is
// included, so nothing is missed after downtime.
func TestTrackerEventListDueToEnd(t *testing.T) {
	f := newEventsFixture(t, "abc", "def")
	now := hourAt(10)
	overdue := f.create("abc", domain.FreeleechEvent, domain.ActiveEventState, 0, 5)
	endsNow := f.create("def", domain.FreeleechEvent, domain.ActiveEventState, 0, 10)
	missedEntirely := f.create("abc", domain.FreeleechEvent, domain.ScheduledEventState, 6, 8)
	f.create("abc", domain.PersonalFreeleechEvent, domain.ActiveEventState, 0, 11) // still running
	f.create("def", domain.PersonalFreeleechEvent, domain.ScheduledEventState, 20, 30)
	f.create("abc", domain.FreeleechEvent, domain.EndedEventState, -10, -5) // already ended

	got, err := f.repo.ListDueToEnd(f.ctx, now)
	if err != nil {
		t.Fatalf("ListDueToEnd: %v", err)
	}
	if g := sortedIDs(got); !slices.Equal(g, ids(overdue, endsNow, missedEntirely)) {
		t.Errorf("ListDueToEnd(10) = %v, want %v", g, ids(overdue, endsNow, missedEntirely))
	}
}

// ---- update ----

// Whether the end is estimated survives storing, and an update can change it either way.
func TestTrackerEventEndsAtEstimated(t *testing.T) {
	f := newEventsFixture(t, "abc")
	e := &domain.TrackerEvent{
		TrackerSlug:     "abc",
		Kind:            domain.FreeleechEvent,
		State:           domain.ActiveEventState,
		StartsAt:        hourAt(0),
		EndsAt:          hourAt(3),
		EndsAtEstimated: true,
	}
	if err := f.repo.Create(f.ctx, e); err != nil {
		t.Fatalf("Create: %v", err)
	}
	if !f.get(e.ID).EndsAtEstimated {
		t.Error("ends_at_estimated after Create = false, want true")
	}
	for _, want := range []bool{false, true} {
		e.EndsAtEstimated = want
		if err := f.repo.Update(f.ctx, e); err != nil {
			t.Fatalf("Update: %v", err)
		}
		if got := f.get(e.ID).EndsAtEstimated; got != want {
			t.Errorf("ends_at_estimated after Update = %v, want %v", got, want)
		}
	}
	other := f.create("abc", domain.PersonalFreeleechEvent, domain.ActiveEventState, 0, 3)
	if f.get(other.ID).EndsAtEstimated {
		t.Error("ends_at_estimated defaults to true, want false")
	}
}

func TestTrackerEventUpdate(t *testing.T) {
	f := newEventsFixture(t, "abc")
	e := f.create("abc", domain.FreeleechEvent, domain.ScheduledEventState, 10, 20)
	created := f.get(e.ID)

	e.Kind = domain.PersonalFreeleechEvent
	e.StartsAt, e.EndsAt = hourAt(12), hourAt(30)
	if err := f.repo.Update(f.ctx, e); err != nil {
		t.Fatalf("Update: %v", err)
	}

	got := f.get(e.ID)
	if got.Kind != domain.PersonalFreeleechEvent || !got.StartsAt.Equal(hourAt(12)) || !got.EndsAt.Equal(hourAt(30)) {
		t.Errorf("after Update = %+v, want personal freeleech 12-30", got)
	}
	if got.TrackerSlug != "abc" || !got.CreatedAt.Equal(created.CreatedAt) {
		t.Errorf("Update changed tracker or created_at: %+v, was %+v", got, created)
	}
	if got.UpdatedAt.Before(created.UpdatedAt) {
		t.Errorf("updated_at = %v, want no earlier than %v", got.UpdatedAt, created.UpdatedAt)
	}
}

// State only changes through UpdateState, so an edit can't undo a change made by the sweep.
func TestTrackerEventUpdateNeverWritesState(t *testing.T) {
	f := newEventsFixture(t, "abc")
	e := f.create("abc", domain.FreeleechEvent, domain.ActiveEventState, 0, 24)
	e.State = domain.ScheduledEventState
	e.EndsAt = hourAt(30)
	if err := f.repo.Update(f.ctx, e); err != nil {
		t.Fatalf("Update: %v", err)
	}
	if got := f.get(e.ID); got.State != domain.ActiveEventState {
		t.Errorf("state after Update = %q, want active (unchanged)", got.State)
	}
}

// The tracker an event belongs to never changes.
func TestTrackerEventUpdateKeepsTracker(t *testing.T) {
	f := newEventsFixture(t, "abc", "def")
	e := f.create("abc", domain.FreeleechEvent, domain.ScheduledEventState, 10, 20)
	e.TrackerSlug = "def"
	if err := f.repo.Update(f.ctx, e); err != nil {
		t.Fatalf("Update: %v", err)
	}
	if got := f.get(e.ID); got.TrackerSlug != "abc" {
		t.Errorf("tracker after Update = %q, want abc", got.TrackerSlug)
	}
}

func TestTrackerEventUpdateMissing(t *testing.T) {
	f := newEventsFixture(t, "abc")
	e := &domain.TrackerEvent{ID: 42, TrackerSlug: "abc", Kind: domain.FreeleechEvent, StartsAt: hourAt(0), EndsAt: hourAt(1)}
	if err := f.repo.Update(f.ctx, e); !errors.Is(err, domain.ErrNotFound) {
		t.Errorf("Update missing = %v, want ErrNotFound", err)
	}
}

// Changing an active event's kind to one that already has an active event breaks the one-active rule.
func TestTrackerEventUpdateKindIntoActiveConflict(t *testing.T) {
	f := newEventsFixture(t, "abc")
	f.create("abc", domain.FreeleechEvent, domain.ActiveEventState, 0, 24)
	personal := f.create("abc", domain.PersonalFreeleechEvent, domain.ActiveEventState, 0, 24)
	personal.Kind = domain.FreeleechEvent
	if err := f.repo.Update(f.ctx, personal); !errors.Is(err, domain.ErrConstraintConflict) {
		t.Errorf("Update kind into an active slot = %v, want ErrConstraintConflict", err)
	}
	if got := f.get(personal.ID); got.Kind != domain.PersonalFreeleechEvent {
		t.Errorf("kind after failed Update = %q, want personal_freeleech", got.Kind)
	}
}

// ---- update state ----

func TestTrackerEventUpdateState(t *testing.T) {
	f := newEventsFixture(t, "abc")
	e := f.create("abc", domain.FreeleechEvent, domain.ScheduledEventState, 0, 24)

	changed, err := f.repo.UpdateState(f.ctx, e.ID, domain.ScheduledEventState, domain.ActiveEventState)
	if err != nil || !changed {
		t.Fatalf("UpdateState(scheduled -> active) = %v, %v, want true, nil", changed, err)
	}
	if got := f.get(e.ID); got.State != domain.ActiveEventState {
		t.Errorf("state = %q, want active", got.State)
	}
}

// Only one caller can move an event out of a state: the second sees false and changes nothing.
func TestTrackerEventUpdateStateOnlyOnce(t *testing.T) {
	f := newEventsFixture(t, "abc")
	e := f.create("abc", domain.FreeleechEvent, domain.ActiveEventState, 0, 24)

	first, err := f.repo.UpdateState(f.ctx, e.ID, domain.ActiveEventState, domain.EndedEventState)
	if err != nil || !first {
		t.Fatalf("first UpdateState = %v, %v, want true, nil", first, err)
	}
	second, err := f.repo.UpdateState(f.ctx, e.ID, domain.ActiveEventState, domain.EndedEventState)
	if err != nil || second {
		t.Errorf("second UpdateState = %v, %v, want false, nil", second, err)
	}
}

// When the event isn't in the expected state, nothing changes.
func TestTrackerEventUpdateStateWrongFrom(t *testing.T) {
	f := newEventsFixture(t, "abc")
	e := f.create("abc", domain.FreeleechEvent, domain.EndedEventState, -24, -1)
	changed, err := f.repo.UpdateState(f.ctx, e.ID, domain.ScheduledEventState, domain.ActiveEventState)
	if err != nil || changed {
		t.Errorf("UpdateState from the wrong state = %v, %v, want false, nil", changed, err)
	}
	if got := f.get(e.ID); got.State != domain.EndedEventState {
		t.Errorf("state = %q, want ended (unchanged)", got.State)
	}
}

func TestTrackerEventUpdateStateMissing(t *testing.T) {
	f := newEventsFixture(t, "abc")
	changed, err := f.repo.UpdateState(f.ctx, 42, domain.ScheduledEventState, domain.ActiveEventState)
	if changed {
		t.Errorf("UpdateState on a missing event = true, want false (err %v)", err)
	}
}

func TestTrackerEventUpdateStateIntoActiveConflict(t *testing.T) {
	f := newEventsFixture(t, "abc")
	f.create("abc", domain.FreeleechEvent, domain.ActiveEventState, 0, 24)
	next := f.create("abc", domain.FreeleechEvent, domain.ScheduledEventState, 30, 40)
	changed, err := f.repo.UpdateState(f.ctx, next.ID, domain.ScheduledEventState, domain.ActiveEventState)
	if !errors.Is(err, domain.ErrConstraintConflict) || changed {
		t.Errorf("activating a second freeleech = %v, %v, want false, ErrConstraintConflict", changed, err)
	}
	if got := f.get(next.ID); got.State != domain.ScheduledEventState {
		t.Errorf("state = %q, want scheduled (unchanged)", got.State)
	}
}

// ---- delete ----

func TestTrackerEventDelete(t *testing.T) {
	f := newEventsFixture(t, "abc")
	gone := f.create("abc", domain.FreeleechEvent, domain.ActiveEventState, 0, 24)
	kept := f.create("abc", domain.PersonalFreeleechEvent, domain.ActiveEventState, 0, 24)

	if err := f.repo.Delete(f.ctx, gone.ID); err != nil {
		t.Fatalf("Delete: %v", err)
	}
	if _, err := f.repo.Get(f.ctx, gone.ID); !errors.Is(err, domain.ErrNotFound) {
		t.Errorf("Get deleted = %v, want ErrNotFound", err)
	}
	f.get(kept.ID)

	if err := f.repo.Delete(f.ctx, gone.ID); !errors.Is(err, domain.ErrNotFound) {
		t.Errorf("Delete twice = %v, want ErrNotFound", err)
	}
}

// ---- transactions ----

// Repository calls join the caller's transaction, so a rollback undoes them.
func TestTrackerEventJoinsTransaction(t *testing.T) {
	db := newTestDB(t)
	seedTracker(t, db, "abc", true)
	repo := NewTrackerEventRepository(db)
	tx := NewTransactor(db)
	ctx := context.Background()

	rollback := errors.New("roll back")
	err := tx.WithinTx(ctx, func(ctx context.Context) error {
		e := &domain.TrackerEvent{TrackerSlug: "abc", Kind: domain.FreeleechEvent, State: domain.ActiveEventState, StartsAt: hourAt(0), EndsAt: hourAt(1)}
		if err := repo.Create(ctx, e); err != nil {
			return err
		}
		return rollback
	})
	if !errors.Is(err, rollback) {
		t.Fatalf("WithinTx = %v, want the rollback error", err)
	}
	if n := rowCount(t, db, "tracker_events", ""); n != 0 {
		t.Errorf("tracker_events has %d rows after rollback, want 0", n)
	}
}
