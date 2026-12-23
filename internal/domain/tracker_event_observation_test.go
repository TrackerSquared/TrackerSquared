package domain

import (
	"errors"
	"testing"
	"time"
)

// An observation reports one kind of event as either checked and not running ("none") or
// running ("active"), until a stated end if the tracker gives one. Anything else is refused rather than guessed at. An end
// at or before polling is still a readable observation (a countdown read as it runs out); the
// service decides what it means.

func observedUntil(t time.Time) TrackerEventObservation {
	return TrackerEventObservation{State: ActiveObserved, EndsAt: &t}
}

func TestTrackerEventObservationValidate(t *testing.T) {
	polled := eventStart
	ok := []struct {
		name string
		obs  TrackerEventObservation
	}{
		{"none", TrackerEventObservation{State: NoneObserved}},
		{"active without an end", TrackerEventObservation{State: ActiveObserved}},
		{"active until later", observedUntil(polled.Add(time.Hour))},
		{"active until one second after polling", observedUntil(polled.Add(time.Second))},
		{"active with an end in another zone", observedUntil(polled.Add(time.Hour).In(time.FixedZone("CEST", 2*60*60)))},
		{"active ending when polled", observedUntil(polled)},
		{"active ending before polled", observedUntil(polled.Add(-time.Hour))},
	}
	for _, c := range ok {
		t.Run(c.name, func(t *testing.T) {
			if err := c.obs.Validate(); err != nil {
				t.Errorf("Validate = %v, want nil", err)
			}
		})
	}

	bad := []struct {
		name string
		obs  TrackerEventObservation
	}{
		{"missing state", TrackerEventObservation{}},
		{"missing state with an end", TrackerEventObservation{EndsAt: new(polled.Add(time.Hour))}},
		{"unknown state", TrackerEventObservation{State: "ended"}},
		{"state in another case", TrackerEventObservation{State: "Active", EndsAt: new(polled.Add(time.Hour))}},
		{"none with an end", TrackerEventObservation{State: NoneObserved, EndsAt: new(polled.Add(time.Hour))}},
		{"active with a zero end", TrackerEventObservation{State: ActiveObserved, EndsAt: &time.Time{}}},
		{"active with fractional seconds", observedUntil(polled.Add(time.Hour + 500*time.Millisecond))},
	}
	for _, c := range bad {
		t.Run(c.name, func(t *testing.T) {
			if err := c.obs.Validate(); !errors.Is(err, ErrBadRequest) {
				t.Errorf("Validate = %v, want ErrBadRequest", err)
			}
		})
	}
}

func TestTrackerDataValidateTrackerEvents(t *testing.T) {
	polled := eventStart
	cases := []struct {
		name    string
		events  map[TrackerEventKind]TrackerEventObservation
		wantErr bool
	}{
		{"no field", nil, false},
		{"empty map", map[TrackerEventKind]TrackerEventObservation{}, false},
		{"both kinds", map[TrackerEventKind]TrackerEventObservation{
			FreeleechEvent:         observedUntil(polled.Add(time.Hour)),
			PersonalFreeleechEvent: {State: NoneObserved},
		}, false},
		{"unknown kind", map[TrackerEventKind]TrackerEventObservation{
			"double_upload": {State: NoneObserved},
		}, true},
		{"one bad observation among good ones", map[TrackerEventKind]TrackerEventObservation{
			FreeleechEvent:         observedUntil(polled.Add(time.Hour)),
			PersonalFreeleechEvent: {State: ActiveObserved, EndsAt: &time.Time{}},
		}, true},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			d := TrackerData{PolledAt: polled, TrackerEvents: c.events}
			err := d.ValidateTrackerEvents()
			if c.wantErr && !errors.Is(err, ErrBadRequest) {
				t.Errorf("ValidateTrackerEvents = %v, want ErrBadRequest", err)
			}
			if !c.wantErr && err != nil {
				t.Errorf("ValidateTrackerEvents = %v, want nil", err)
			}
		})
	}
}

// Merging data from several steps keeps each kind's latest observation and leaves kinds the
// newer data didn't check alone.
func TestTrackerDataMergeTrackerEvents(t *testing.T) {
	end := eventStart.Add(time.Hour)
	d := TrackerData{TrackerEvents: map[TrackerEventKind]TrackerEventObservation{
		FreeleechEvent:         {State: NoneObserved},
		PersonalFreeleechEvent: {State: NoneObserved},
	}}
	d.Merge(TrackerData{TrackerEvents: map[TrackerEventKind]TrackerEventObservation{
		FreeleechEvent: observedUntil(end),
	}})
	if got := d.TrackerEvents[FreeleechEvent]; got.State != ActiveObserved || got.EndsAt == nil || !got.EndsAt.Equal(end) {
		t.Errorf("freeleech after merge = %+v, want active until %v", got, end)
	}
	if got := d.TrackerEvents[PersonalFreeleechEvent]; got.State != NoneObserved {
		t.Errorf("personal freeleech after merge = %+v, want the earlier none", got)
	}

	empty := TrackerData{}
	empty.Merge(TrackerData{TrackerEvents: map[TrackerEventKind]TrackerEventObservation{FreeleechEvent: {State: NoneObserved}}})
	if len(empty.TrackerEvents) != 1 {
		t.Errorf("merge into data without observations = %v, want the one observation", empty.TrackerEvents)
	}

	unchanged := TrackerData{TrackerEvents: map[TrackerEventKind]TrackerEventObservation{FreeleechEvent: {State: NoneObserved}}}
	unchanged.Merge(TrackerData{})
	if len(unchanged.TrackerEvents) != 1 {
		t.Errorf("merging data without observations dropped them: %v", unchanged.TrackerEvents)
	}
}

// Data carrying only an observation still carries something.
func TestTrackerDataWithOnlyObservationsIsNotEmpty(t *testing.T) {
	d := TrackerData{TrackerEvents: map[TrackerEventKind]TrackerEventObservation{FreeleechEvent: {State: NoneObserved}}}
	if d.IsEmpty() {
		t.Error("IsEmpty = true for data with an observation, want false")
	}
}
