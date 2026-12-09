package domain

import (
	"errors"
	"testing"
	"time"
)

var eventStart = time.Date(2026, 1, 1, 12, 0, 0, 0, time.UTC)

func validEvent() TrackerEvent {
	return TrackerEvent{
		TrackerSlug: "abc",
		Kind:        FreeleechEvent,
		State:       ActiveEventState,
		StartsAt:    eventStart,
		EndsAt:      eventStart.Add(24 * time.Hour),
	}
}

// Only the fixed v1 kinds are known; anything else, including different casing, is rejected.
func TestTrackerEventKindValidate(t *testing.T) {
	cases := []struct {
		kind TrackerEventKind
		want bool
	}{
		{FreeleechEvent, true},
		{PersonalFreeleechEvent, true},
		{"", false},
		{"Freeleech", false},
		{"double_upload", false},
	}
	for _, c := range cases {
		if got := c.kind.Validate(); got != c.want {
			t.Errorf("TrackerEventKind(%q).Validate() = %v, want %v", c.kind, got, c.want)
		}
	}
}

func TestTrackerEventStateValidate(t *testing.T) {
	cases := []struct {
		state TrackerEventState
		want  bool
	}{
		{ScheduledEventState, true},
		{ActiveEventState, true},
		{EndedEventState, true},
		{"", false},
		{"open", false},
		{"Active", false},
	}
	for _, c := range cases {
		if got := c.state.Validate(); got != c.want {
			t.Errorf("TrackerEventState(%q).Validate() = %v, want %v", c.state, got, c.want)
		}
	}
}

func TestTrackerEventValidate(t *testing.T) {
	cases := []struct {
		name   string
		modify func(e *TrackerEvent)
		valid  bool
	}{
		{"valid", func(e *TrackerEvent) {}, true},
		{"personal freeleech", func(e *TrackerEvent) { e.Kind = PersonalFreeleechEvent }, true},
		{"one second long", func(e *TrackerEvent) { e.EndsAt = e.StartsAt.Add(time.Second) }, true},
		{"blank tracker slug", func(e *TrackerEvent) { e.TrackerSlug = "" }, false},
		{"unknown kind", func(e *TrackerEvent) { e.Kind = "silver" }, false},
		{"blank kind", func(e *TrackerEvent) { e.Kind = "" }, false},
		{"unknown state", func(e *TrackerEvent) { e.State = "paused" }, false},
		{"blank state", func(e *TrackerEvent) { e.State = "" }, false},
		{"missing start", func(e *TrackerEvent) { e.StartsAt = time.Time{} }, false},
		{"missing end", func(e *TrackerEvent) { e.EndsAt = time.Time{} }, false},
		{"end equals start", func(e *TrackerEvent) { e.EndsAt = e.StartsAt }, false},
		{"end before start", func(e *TrackerEvent) { e.EndsAt = e.StartsAt.Add(-time.Hour) }, false},
		{"fractional start", func(e *TrackerEvent) { e.StartsAt = e.StartsAt.Add(250 * time.Millisecond) }, false},
		{"fractional end", func(e *TrackerEvent) { e.EndsAt = e.EndsAt.Add(time.Nanosecond) }, false},
		{"end half a second after start", func(e *TrackerEvent) { e.EndsAt = e.StartsAt.Add(500 * time.Millisecond) }, false},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			e := validEvent()
			c.modify(&e)
			err := e.Validate()
			if c.valid && err != nil {
				t.Errorf("Validate() = %v, want nil", err)
			}
			if !c.valid && !errors.Is(err, ErrBadRequest) {
				t.Errorf("Validate() = %v, want ErrBadRequest", err)
			}
		})
	}
}

// An event is scheduled before its start, active from its start, and ended from its end.
// Both boundaries belong to the later state.
func TestTrackerEventStateAt(t *testing.T) {
	e := validEvent()
	cases := []struct {
		name string
		now  time.Time
		want TrackerEventState
	}{
		{"long before start", e.StartsAt.Add(-48 * time.Hour), ScheduledEventState},
		{"just before start", e.StartsAt.Add(-time.Nanosecond), ScheduledEventState},
		{"at start", e.StartsAt, ActiveEventState},
		{"midway", e.StartsAt.Add(12 * time.Hour), ActiveEventState},
		{"just before end", e.EndsAt.Add(-time.Nanosecond), ActiveEventState},
		{"at end", e.EndsAt, EndedEventState},
		{"long after end", e.EndsAt.Add(48 * time.Hour), EndedEventState},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			if got := e.StateAt(c.now); got != c.want {
				t.Errorf("StateAt(%v) = %q, want %q", c.now, got, c.want)
			}
		})
	}
}

// StateAt compares instants, so the time zone of now doesn't matter.
func TestTrackerEventStateAtIgnoresTimeZone(t *testing.T) {
	e := validEvent()
	paris, err := time.LoadLocation("Europe/Paris")
	if err != nil {
		t.Skipf("no tz data: %v", err)
	}
	// 12:30 in Paris is 11:30 UTC, half an hour before the event starts.
	now := time.Date(2026, 1, 1, 12, 30, 0, 0, paris)
	if got := e.StateAt(now); got != ScheduledEventState {
		t.Errorf("StateAt(12:30 Paris) = %q, want %q", got, ScheduledEventState)
	}
}
