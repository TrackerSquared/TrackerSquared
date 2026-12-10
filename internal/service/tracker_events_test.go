package service

import (
	"errors"
	"slices"
	"strconv"
	"strings"
	"testing"
	"time"

	"github.com/TrackerSquared/TrackerSquared/internal/domain"
	"github.com/TrackerSquared/TrackerSquared/internal/repository"
)

// The service works out state from the real clock, so these tests place events hours away from
// now, well clear of any boundary.

type eventsFixture struct {
	*testApp
	repo   *repository.TrackerEventRepository
	events *TrackerEventService
	now    time.Time
}

func newEventsFixture(t *testing.T, trackerSlugs ...string) *eventsFixture {
	t.Helper()
	a := newTestApp(t)
	for _, slug := range trackerSlugs {
		a.seedTracker(slug, true)
	}
	repo := repository.NewTrackerEventRepository(a.db)
	return &eventsFixture{
		testApp: a,
		repo:    repo,
		events:  NewTrackerEventService(repo, a.trackers, a.transactor, a.events, a.evaluator),
		now:     time.Now().UTC().Truncate(time.Second),
	}
}

// hours is now plus h hours.
func (f *eventsFixture) hours(h float64) time.Time {
	return f.now.Add(time.Duration(h * float64(time.Hour)))
}

func (f *eventsFixture) event(trackerSlug string, kind domain.TrackerEventKind, start, end float64) *domain.TrackerEvent {
	return &domain.TrackerEvent{TrackerSlug: trackerSlug, Kind: kind, StartsAt: f.hours(start), EndsAt: f.hours(end)}
}

// create adds an event through the service, failing the test if it's refused.
func (f *eventsFixture) create(trackerSlug string, kind domain.TrackerEventKind, start, end float64) *domain.TrackerEvent {
	f.t.Helper()
	e := f.event(trackerSlug, kind, start, end)
	if err := f.events.Create(f.ctx, e, false); err != nil {
		f.t.Fatalf("Create %s %v..%v: %v", kind, start, end, err)
	}
	return e
}

func (f *eventsFixture) stored(id int64) *domain.TrackerEvent {
	f.t.Helper()
	e, err := f.repo.Get(f.ctx, id)
	if err != nil {
		f.t.Fatalf("Get %d: %v", id, err)
	}
	return e
}

func (f *eventsFixture) eventCount() int {
	f.t.Helper()
	var n int
	if err := f.db.QueryRow(`SELECT COUNT(*) FROM tracker_events`).Scan(&n); err != nil {
		f.t.Fatalf("count events: %v", err)
	}
	return n
}

func (f *eventsFixture) edit(e *domain.TrackerEvent, start, end float64) *domain.TrackerEvent {
	return &domain.TrackerEvent{ID: e.ID, Kind: e.Kind, StartsAt: f.hours(start), EndsAt: f.hours(end)}
}

func eventIDList(events []*domain.TrackerEvent) []int64 {
	ids := []int64{}
	for _, e := range events {
		ids = append(ids, e.ID)
	}
	slices.Sort(ids)
	return ids
}

// ---- create ----

// The state of a new event comes from its times.
func TestTrackerEventServiceCreateWorksOutState(t *testing.T) {
	cases := []struct {
		name       string
		start, end float64
		want       domain.TrackerEventState
	}{
		{"starts later", 24, 48, domain.ScheduledEventState},
		{"running now", -1, 24, domain.ActiveEventState},
		{"already over (backfilled history)", -48, -24, domain.EndedEventState},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			f := newEventsFixture(t, "abc")
			e := f.create("abc", domain.FreeleechEvent, c.start, c.end)
			if e.ID == 0 || e.State != c.want {
				t.Errorf("created = id %d, state %q, want an id and %q", e.ID, e.State, c.want)
			}
			if got := f.stored(e.ID); got.State != c.want {
				t.Errorf("stored state = %q, want %q", got.State, c.want)
			}
		})
	}
}

// The service decides state; a state set by the caller doesn't stick.
func TestTrackerEventServiceCreateIgnoresCallerState(t *testing.T) {
	f := newEventsFixture(t, "abc")
	e := f.event("abc", domain.FreeleechEvent, 24, 48)
	e.State = domain.EndedEventState
	if err := f.events.Create(f.ctx, e, false); err != nil {
		t.Fatalf("Create: %v", err)
	}
	if got := f.stored(e.ID); got.State != domain.ScheduledEventState {
		t.Errorf("stored state = %q, want scheduled", got.State)
	}
}

func TestTrackerEventServiceCreateRejectsInvalid(t *testing.T) {
	cases := []struct {
		name   string
		modify func(f *eventsFixture, e *domain.TrackerEvent)
	}{
		{"unknown kind", func(f *eventsFixture, e *domain.TrackerEvent) { e.Kind = "silver" }},
		{"missing start", func(f *eventsFixture, e *domain.TrackerEvent) { e.StartsAt = time.Time{} }},
		{"missing end", func(f *eventsFixture, e *domain.TrackerEvent) { e.EndsAt = time.Time{} }},
		{"end equals start", func(f *eventsFixture, e *domain.TrackerEvent) { e.EndsAt = e.StartsAt }},
		{"end before start", func(f *eventsFixture, e *domain.TrackerEvent) { e.EndsAt = e.StartsAt.Add(-time.Hour) }},
		{"blank tracker", func(f *eventsFixture, e *domain.TrackerEvent) { e.TrackerSlug = "" }},
		{"fractional seconds", func(f *eventsFixture, e *domain.TrackerEvent) { e.EndsAt = e.EndsAt.Add(500 * time.Millisecond) }},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			f := newEventsFixture(t, "abc")
			e := f.event("abc", domain.FreeleechEvent, 24, 48)
			c.modify(f, e)
			if err := f.events.Create(f.ctx, e, false); !errors.Is(err, domain.ErrBadRequest) {
				t.Errorf("Create = %v, want ErrBadRequest", err)
			}
			if n := f.eventCount(); n != 0 {
				t.Errorf("%d events stored after a rejected create, want 0", n)
			}
		})
	}
}

func TestTrackerEventServiceCreateForUnknownTracker(t *testing.T) {
	f := newEventsFixture(t)
	e := f.event("nope", domain.FreeleechEvent, -1, 24)
	if err := f.events.Create(f.ctx, e, false); !errors.Is(err, domain.ErrTrackerNotFound) {
		t.Errorf("Create for unknown tracker = %v, want ErrTrackerNotFound", err)
	}
}

// A manual event that overlaps or touches an unended event of the same kind on the same tracker is
// refused with a conflict naming the existing event, and nothing is stored.
func TestTrackerEventServiceCreateRejectsOverlap(t *testing.T) {
	cases := []struct {
		name       string
		start, end float64
	}{
		{"overlaps the running event", 12, 30},
		{"inside the running event", 2, 4},
		{"covers the running event", -2, 30},
		{"starts when the running event ends", 24, 30},
		{"overlaps the scheduled event", 45, 50},
		{"ends when the scheduled event starts", 40, 48},
		{"bridges both", 20, 50},
		{"backfill overlapping the running event", -1.5, -0.5},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			f := newEventsFixture(t, "abc")
			running := f.create("abc", domain.FreeleechEvent, -1, 24)
			scheduled := f.create("abc", domain.FreeleechEvent, 48, 72)

			err := f.events.Create(f.ctx, f.event("abc", domain.FreeleechEvent, c.start, c.end), false)
			if !errors.Is(err, domain.ErrTrackerEventOverlap) || !errors.Is(err, domain.ErrConflict) {
				t.Fatalf("Create = %v, want ErrTrackerEventOverlap (a conflict)", err)
			}
			if !strings.Contains(err.Error(), strconv.FormatInt(running.ID, 10)) && !strings.Contains(err.Error(), strconv.FormatInt(scheduled.ID, 10)) {
				t.Errorf("conflict %q doesn't name the existing event", err)
			}
			if n := f.eventCount(); n != 2 {
				t.Errorf("%d events stored, want the original 2", n)
			}
		})
	}
}

// Overlap only matters for the same kind on the same tracker, and only against unended events.
func TestTrackerEventServiceCreateAllowsUnrelatedOverlap(t *testing.T) {
	f := newEventsFixture(t, "abc", "def")
	f.create("abc", domain.FreeleechEvent, -1, 24)
	f.create("abc", domain.FreeleechEvent, -72, -48) // ended

	f.create("abc", domain.PersonalFreeleechEvent, 0, 12) // other kind
	f.create("def", domain.FreeleechEvent, 0, 12)         // other tracker
	f.create("abc", domain.FreeleechEvent, 30, 40)        // gap after the running event
	f.create("abc", domain.FreeleechEvent, -60, -50)      // overlaps only the ended event
}

// ---- update ----

// Extending a running event keeps it running.
func TestTrackerEventServiceUpdateExtends(t *testing.T) {
	f := newEventsFixture(t, "abc")
	e := f.create("abc", domain.FreeleechEvent, -1, 24)

	upd := f.edit(e, -1, 48)
	if err := f.events.Update(f.ctx, upd, false); err != nil {
		t.Fatalf("Update: %v", err)
	}
	got := f.stored(e.ID)
	if got.State != domain.ActiveEventState || !got.EndsAt.Equal(f.hours(48)) {
		t.Errorf("after extending = %q ending %v, want active ending %v", got.State, got.EndsAt, f.hours(48))
	}
}

// Setting the end to now ends the event straight away; that's how a manual "end now" works.
func TestTrackerEventServiceUpdateEndNow(t *testing.T) {
	f := newEventsFixture(t, "abc")
	e := f.create("abc", domain.FreeleechEvent, -1, 24)

	upd := &domain.TrackerEvent{ID: e.ID, Kind: e.Kind, StartsAt: e.StartsAt, EndsAt: time.Now().Truncate(time.Second)}
	if err := f.events.Update(f.ctx, upd, false); err != nil {
		t.Fatalf("Update: %v", err)
	}
	if upd.State != domain.EndedEventState {
		t.Errorf("returned state = %q, want ended", upd.State)
	}
	if got := f.stored(e.ID); got.State != domain.EndedEventState {
		t.Errorf("stored state = %q, want ended", got.State)
	}
}

// Edits can move a scheduled event to any state its new times put it in.
func TestTrackerEventServiceUpdateScheduled(t *testing.T) {
	cases := []struct {
		name       string
		start, end float64
		want       domain.TrackerEventState
	}{
		{"moved later", 30, 50, domain.ScheduledEventState},
		{"start moved to the past", -1, 48, domain.ActiveEventState},
		{"moved wholly into the past", -48, -24, domain.EndedEventState},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			f := newEventsFixture(t, "abc")
			e := f.create("abc", domain.FreeleechEvent, 24, 48)
			upd := f.edit(e, c.start, c.end)
			if err := f.events.Update(f.ctx, upd, false); err != nil {
				t.Fatalf("Update: %v", err)
			}
			got := f.stored(e.ID)
			if got.State != c.want || !got.StartsAt.Equal(f.hours(c.start)) || !got.EndsAt.Equal(f.hours(c.end)) {
				t.Errorf("stored = %q %v..%v, want %q %v..%v", got.State, got.StartsAt, got.EndsAt, c.want, f.hours(c.start), f.hours(c.end))
			}
			if upd.State != c.want {
				t.Errorf("returned state = %q, want %q", upd.State, c.want)
			}
		})
	}
}

// A running event can't be rescheduled, and an ended event can't be reopened. Nothing changes.
func TestTrackerEventServiceUpdateNeverMovesBack(t *testing.T) {
	cases := []struct {
		name               string
		start, end         float64
		editStart, editEnd float64
	}{
		{"running event moved to the future", -1, 24, 2, 24},
		{"ended event reopened", -48, -24, -48, 24},
		{"ended event moved to the future", -48, -24, 24, 48},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			f := newEventsFixture(t, "abc")
			e := f.create("abc", domain.FreeleechEvent, c.start, c.end)
			before := f.stored(e.ID)

			err := f.events.Update(f.ctx, f.edit(e, c.editStart, c.editEnd), false)
			if !errors.Is(err, domain.ErrBadRequest) {
				t.Errorf("Update = %v, want ErrBadRequest", err)
			}
			got := f.stored(e.ID)
			if got.State != before.State || !got.StartsAt.Equal(before.StartsAt) || !got.EndsAt.Equal(before.EndsAt) {
				t.Errorf("stored after a rejected update = %+v, want unchanged %+v", got, before)
			}
		})
	}
}

// Ended events can still be corrected, as long as they stay in the past.
func TestTrackerEventServiceUpdateEndedInThePast(t *testing.T) {
	f := newEventsFixture(t, "abc")
	e := f.create("abc", domain.FreeleechEvent, -48, -24)
	if err := f.events.Update(f.ctx, f.edit(e, -50, -20), false); err != nil {
		t.Fatalf("Update: %v", err)
	}
	got := f.stored(e.ID)
	if got.State != domain.EndedEventState || !got.StartsAt.Equal(f.hours(-50)) || !got.EndsAt.Equal(f.hours(-20)) {
		t.Errorf("stored = %+v, want ended, -50..-20", got)
	}
}

// An event doesn't conflict with itself, so it can be edited over its own old times.
func TestTrackerEventServiceUpdateOverItself(t *testing.T) {
	f := newEventsFixture(t, "abc")
	e := f.create("abc", domain.FreeleechEvent, 24, 48)
	if err := f.events.Update(f.ctx, f.edit(e, 30, 40), false); err != nil {
		t.Errorf("Update inside its own window = %v, want nil", err)
	}
}

func TestTrackerEventServiceUpdateRejectsOverlap(t *testing.T) {
	f := newEventsFixture(t, "abc")
	running := f.create("abc", domain.FreeleechEvent, -1, 24)
	scheduled := f.create("abc", domain.FreeleechEvent, 48, 72)

	err := f.events.Update(f.ctx, f.edit(scheduled, 24, 72), false)
	if !errors.Is(err, domain.ErrTrackerEventOverlap) {
		t.Fatalf("Update touching the running event = %v, want ErrTrackerEventOverlap", err)
	}
	if !strings.Contains(err.Error(), strconv.FormatInt(running.ID, 10)) {
		t.Errorf("conflict %q doesn't name event %d", err, running.ID)
	}
	if got := f.stored(scheduled.ID); !got.StartsAt.Equal(f.hours(48)) {
		t.Errorf("scheduled event start = %v, want unchanged %v", got.StartsAt, f.hours(48))
	}
}

// Changing kind is an edit like any other, so it's refused when the new kind already has an
// overlapping event.
func TestTrackerEventServiceUpdateKindIntoOverlap(t *testing.T) {
	f := newEventsFixture(t, "abc")
	f.create("abc", domain.FreeleechEvent, -1, 24)
	personal := f.create("abc", domain.PersonalFreeleechEvent, -1, 24)

	upd := f.edit(personal, -1, 24)
	upd.Kind = domain.FreeleechEvent
	if err := f.events.Update(f.ctx, upd, false); !errors.Is(err, domain.ErrConflict) {
		t.Errorf("Update kind onto a running freeleech = %v, want a conflict", err)
	}
	if got := f.stored(personal.ID); got.Kind != domain.PersonalFreeleechEvent {
		t.Errorf("kind = %q, want personal_freeleech (unchanged)", got.Kind)
	}
}

func TestTrackerEventServiceUpdateRejectsInvalid(t *testing.T) {
	f := newEventsFixture(t, "abc")
	e := f.create("abc", domain.FreeleechEvent, 24, 48)
	for name, upd := range map[string]*domain.TrackerEvent{
		"end before start": f.edit(e, 48, 24),
		"unknown kind":     {ID: e.ID, Kind: "silver", StartsAt: f.hours(24), EndsAt: f.hours(48)},
		"missing end":      {ID: e.ID, Kind: e.Kind, StartsAt: f.hours(24)},
	} {
		if err := f.events.Update(f.ctx, upd, false); !errors.Is(err, domain.ErrBadRequest) {
			t.Errorf("%s: Update = %v, want ErrBadRequest", name, err)
		}
	}
}

// An event can't be moved to another tracker; leaving the tracker out keeps the existing one.
func TestTrackerEventServiceUpdateTracker(t *testing.T) {
	f := newEventsFixture(t, "abc", "def")
	e := f.create("abc", domain.FreeleechEvent, 24, 48)

	moved := f.edit(e, 24, 48)
	moved.TrackerSlug = "def"
	if err := f.events.Update(f.ctx, moved, false); !errors.Is(err, domain.ErrBadRequest) {
		t.Errorf("Update to another tracker = %v, want ErrBadRequest", err)
	}

	same := f.edit(e, 24, 50)
	if err := f.events.Update(f.ctx, same, false); err != nil {
		t.Fatalf("Update without a tracker: %v", err)
	}
	if same.TrackerSlug != "abc" {
		t.Errorf("returned tracker = %q, want abc", same.TrackerSlug)
	}
	if got := f.stored(e.ID); got.TrackerSlug != "abc" {
		t.Errorf("stored tracker = %q, want abc", got.TrackerSlug)
	}
}

// The returned event matches what was stored, including fields the caller didn't send.
func TestTrackerEventServiceUpdateReturnsStoredEvent(t *testing.T) {
	f := newEventsFixture(t, "abc")
	e := f.create("abc", domain.FreeleechEvent, 24, 48)
	upd := f.edit(e, 24, 50)
	if err := f.events.Update(f.ctx, upd, false); err != nil {
		t.Fatalf("Update: %v", err)
	}
	got := f.stored(e.ID)
	if upd.TrackerSlug != got.TrackerSlug || upd.State != got.State || !upd.CreatedAt.Equal(got.CreatedAt) || upd.UpdatedAt.IsZero() {
		t.Errorf("returned = %+v, stored = %+v", upd, got)
	}
}

func TestTrackerEventServiceUpdateMissing(t *testing.T) {
	f := newEventsFixture(t, "abc")
	upd := &domain.TrackerEvent{ID: 42, Kind: domain.FreeleechEvent, StartsAt: f.hours(24), EndsAt: f.hours(48)}
	if err := f.events.Update(f.ctx, upd, false); !errors.Is(err, domain.ErrNotFound) {
		t.Errorf("Update missing = %v, want ErrNotFound", err)
	}
}

// ---- delete ----

func TestTrackerEventServiceDelete(t *testing.T) {
	f := newEventsFixture(t, "abc")
	e := f.create("abc", domain.FreeleechEvent, -1, 24)
	if err := f.events.Delete(f.ctx, e.ID, false); err != nil {
		t.Fatalf("Delete: %v", err)
	}
	if _, err := f.events.Get(f.ctx, e.ID); !errors.Is(err, domain.ErrNotFound) {
		t.Errorf("Get deleted = %v, want ErrNotFound", err)
	}
	if err := f.events.Delete(f.ctx, e.ID, true); !errors.Is(err, domain.ErrNotFound) {
		t.Errorf("Delete twice = %v, want ErrNotFound", err)
	}
}

// Deleting the running event frees its slot for a new one.
func TestTrackerEventServiceDeleteFreesSlot(t *testing.T) {
	f := newEventsFixture(t, "abc")
	e := f.create("abc", domain.FreeleechEvent, -1, 24)
	if err := f.events.Delete(f.ctx, e.ID, false); err != nil {
		t.Fatalf("Delete: %v", err)
	}
	f.create("abc", domain.FreeleechEvent, -1, 24)
}

// ---- listing ----

func TestTrackerEventServiceLists(t *testing.T) {
	f := newEventsFixture(t, "abc", "def")
	ended := f.create("abc", domain.FreeleechEvent, -48, -24)
	running := f.create("abc", domain.FreeleechEvent, -1, 24)
	otherRunning := f.create("def", domain.PersonalFreeleechEvent, -1, 6)
	scheduled := f.create("def", domain.FreeleechEvent, 48, 72)

	all, err := f.events.List(f.ctx, nil, nil)
	if err != nil {
		t.Fatalf("List: %v", err)
	}
	if got, want := eventIDList(all), eventIDList([]*domain.TrackerEvent{ended, running, otherRunning, scheduled}); !slices.Equal(got, want) {
		t.Errorf("List = %v, want %v", got, want)
	}

	mine, err := f.events.ListByTracker(f.ctx, "abc", nil, nil)
	if err != nil {
		t.Fatalf("ListByTracker: %v", err)
	}
	if got, want := eventIDList(mine), eventIDList([]*domain.TrackerEvent{ended, running}); !slices.Equal(got, want) {
		t.Errorf("ListByTracker(abc) = %v, want %v", got, want)
	}

	from, to := f.hours(0), f.hours(12)
	window, err := f.events.List(f.ctx, &from, &to)
	if err != nil {
		t.Fatalf("List(range): %v", err)
	}
	if got, want := eventIDList(window), eventIDList([]*domain.TrackerEvent{running, otherRunning}); !slices.Equal(got, want) {
		t.Errorf("List(0..12h) = %v, want %v", got, want)
	}

	active, err := f.events.ListActive(f.ctx)
	if err != nil {
		t.Fatalf("ListActive: %v", err)
	}
	if got, want := eventIDList(active), eventIDList([]*domain.TrackerEvent{running, otherRunning}); !slices.Equal(got, want) {
		t.Errorf("ListActive = %v, want %v", got, want)
	}
}

// A range that ends before it starts is a bad request; a single instant is fine.
func TestTrackerEventServiceListRange(t *testing.T) {
	f := newEventsFixture(t, "abc")
	from, to := f.hours(12), f.hours(0)
	if _, err := f.events.List(f.ctx, &from, &to); !errors.Is(err, domain.ErrBadRequest) {
		t.Errorf("List(from after to) = %v, want ErrBadRequest", err)
	}
	if _, err := f.events.ListByTracker(f.ctx, "abc", &from, &to); !errors.Is(err, domain.ErrBadRequest) {
		t.Errorf("ListByTracker(from after to) = %v, want ErrBadRequest", err)
	}
	instant := f.hours(1)
	if _, err := f.events.List(f.ctx, &instant, &instant); err != nil {
		t.Errorf("List(from == to) = %v, want nil", err)
	}
}
