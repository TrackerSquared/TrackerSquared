package domain

import (
	"errors"
	"reflect"
	"testing"
	"time"
)

// Tracker event nodes read a TrackerEventSnapshot that the evaluator attaches with
// WithTrackerEvents. event_started / event_ended are true only in the run caused by that change;
// event_active and has_freeleech are true for as long as the state holds.

func started(kind TrackerEventKind) Trigger { return Trigger{Operator: EventStarted, Kind: kind} }
func ended(kind TrackerEventKind) Trigger   { return Trigger{Operator: EventEnded, Kind: kind} }
func active(kind TrackerEventKind) Trigger  { return Trigger{Operator: EventActive, Kind: kind} }

var hasFreeleech = Trigger{Operator: HasFreeleech}

func runningEvent(id int64, kind TrackerEventKind) TrackerEvent {
	return TrackerEvent{ID: id, TrackerSlug: "t1", Kind: kind, State: ActiveEventState, StartsAt: checkTime.Add(-time.Hour), EndsAt: checkTime.Add(time.Hour)}
}

func changed(event TrackerEvent, from TrackerEventState, to TrackerEventState) *TrackerEventChange {
	event.State = to
	return &TrackerEventChange{Event: event, From: from}
}

// checkEvents evaluates trigger against checkPoint (ratio 3, tokens 7, the same a day before) with the snapshot
// attached; a nil snapshot evaluates against the plain env, as a run without tracker events.
func checkEvents(t *testing.T, trigger Trigger, snapshot *TrackerEventSnapshot) (bool, error) {
	t.Helper()
	node, err := trigger.ToNode()
	if err != nil {
		t.Fatalf("ToNode(%+v): %v", trigger, err)
	}
	dayBefore := checkPoint()
	dayBefore.Timestamp = checkTime.Add(-24 * time.Hour)
	data := &fakeData{points: []DataPoint{dayBefore, checkPoint()}}
	env := NewEnv(checkPoint(), 1, checkTime, data.get)
	if snapshot != nil {
		env = WithTrackerEvents(env, *snapshot)
	}
	return node.Check(env)
}

func TestEventChangeNodes(t *testing.T) {
	fl := runningEvent(1, FreeleechEvent)
	pfl := runningEvent(2, PersonalFreeleechEvent)
	cases := []struct {
		name     string
		trigger  Trigger
		snapshot TrackerEventSnapshot
		want     bool
	}{
		{"started: scheduled to active", started(FreeleechEvent), TrackerEventSnapshot{Change: changed(fl, ScheduledEventState, ActiveEventState)}, true},
		{"started: new event, already active", started(FreeleechEvent), TrackerEventSnapshot{Change: changed(fl, "", ActiveEventState)}, true},
		{"started: other kind", started(FreeleechEvent), TrackerEventSnapshot{Change: changed(pfl, ScheduledEventState, ActiveEventState)}, false},
		{"started: personal", started(PersonalFreeleechEvent), TrackerEventSnapshot{Change: changed(pfl, ScheduledEventState, ActiveEventState)}, true},
		{"started: an end", started(FreeleechEvent), TrackerEventSnapshot{Change: changed(fl, ActiveEventState, EndedEventState)}, false},
		// the evaluator splits a skipped window into started then ended, so the node itself
		// only answers for the move it's shown
		{"started: scheduled straight to ended", started(FreeleechEvent), TrackerEventSnapshot{Change: changed(fl, ScheduledEventState, EndedEventState)}, false},
		{"started: no state change", started(FreeleechEvent), TrackerEventSnapshot{Change: changed(fl, ActiveEventState, ActiveEventState)}, false},
		{"started: newly scheduled", started(FreeleechEvent), TrackerEventSnapshot{Change: changed(fl, "", ScheduledEventState)}, false},
		{"started: no change in this run", started(FreeleechEvent), TrackerEventSnapshot{Active: []TrackerEvent{fl}}, false},

		{"ended: active to ended", ended(FreeleechEvent), TrackerEventSnapshot{Change: changed(fl, ActiveEventState, EndedEventState)}, true},
		{"ended: scheduled straight to ended", ended(FreeleechEvent), TrackerEventSnapshot{Change: changed(fl, ScheduledEventState, EndedEventState)}, true},
		{"ended: other kind", ended(PersonalFreeleechEvent), TrackerEventSnapshot{Change: changed(fl, ActiveEventState, EndedEventState)}, false},
		{"ended: a start", ended(FreeleechEvent), TrackerEventSnapshot{Change: changed(fl, ScheduledEventState, ActiveEventState)}, false},
		{"ended: no state change", ended(FreeleechEvent), TrackerEventSnapshot{Change: changed(fl, EndedEventState, EndedEventState)}, false},
		{"ended: no change in this run", ended(FreeleechEvent), TrackerEventSnapshot{}, false},

		// "any" matches every kind, but is still only true for an actual start or end
		{"started any: site", started(AnyEventKind), TrackerEventSnapshot{Change: changed(fl, ScheduledEventState, ActiveEventState)}, true},
		{"started any: personal", started(AnyEventKind), TrackerEventSnapshot{Change: changed(pfl, "", ActiveEventState)}, true},
		{"started any: an end", started(AnyEventKind), TrackerEventSnapshot{Change: changed(fl, ActiveEventState, EndedEventState)}, false},
		{"started any: no state change", started(AnyEventKind), TrackerEventSnapshot{Change: changed(pfl, ActiveEventState, ActiveEventState)}, false},
		{"started any: no change in this run", started(AnyEventKind), TrackerEventSnapshot{Active: []TrackerEvent{fl, pfl}}, false},
		{"ended any: personal", ended(AnyEventKind), TrackerEventSnapshot{Change: changed(pfl, ActiveEventState, EndedEventState)}, true},
		{"ended any: site, personal still running", ended(AnyEventKind), TrackerEventSnapshot{Change: changed(fl, ActiveEventState, EndedEventState), Active: []TrackerEvent{pfl}}, true},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			got, err := checkEvents(t, c.trigger, &c.snapshot)
			if err != nil || got != c.want {
				t.Errorf("Check = %v, %v; want %v, nil", got, err, c.want)
			}
		})
	}
}

// Datapoint and timed runs have no change: start and end nodes are plainly false there, not an
// error, so an automation that also has metric conditions is still evaluated cleanly.
func TestEventChangeNodesFalseWithoutTrackerEvents(t *testing.T) {
	for _, trigger := range []Trigger{started(FreeleechEvent), ended(PersonalFreeleechEvent)} {
		got, err := checkEvents(t, trigger, nil)
		if got || err != nil {
			t.Errorf("%s on a plain env = %v, %v; want false, nil", trigger.Operator, got, err)
		}
		got, err = checkOn(t, trigger, NewEmptyEnv())
		if got || err != nil {
			t.Errorf("%s on an empty env = %v, %v; want false, nil", trigger.Operator, got, err)
		}
	}
}

// checkOn evaluates trigger against env.
func checkOn(t *testing.T, trigger Trigger, env Env) (bool, error) {
	t.Helper()
	node, err := trigger.ToNode()
	if err != nil {
		t.Fatalf("ToNode(%+v): %v", trigger, err)
	}
	return node.Check(env)
}

func TestEventActiveNode(t *testing.T) {
	fl := runningEvent(1, FreeleechEvent)
	pfl := runningEvent(2, PersonalFreeleechEvent)
	cases := []struct {
		name     string
		trigger  Trigger
		snapshot TrackerEventSnapshot
		want     bool
	}{
		{"running", active(FreeleechEvent), TrackerEventSnapshot{Active: []TrackerEvent{fl}}, true},
		{"running among others", active(PersonalFreeleechEvent), TrackerEventSnapshot{Active: []TrackerEvent{fl, pfl}}, true},
		{"only another kind running", active(PersonalFreeleechEvent), TrackerEventSnapshot{Active: []TrackerEvent{fl}}, false},
		{"nothing running", active(FreeleechEvent), TrackerEventSnapshot{}, false},
		{"perk only", active(FreeleechEvent), TrackerEventSnapshot{HasFreeleechPerk: true}, false},
		{"run caused by its start", active(FreeleechEvent), TrackerEventSnapshot{Change: changed(fl, ScheduledEventState, ActiveEventState), Active: []TrackerEvent{fl}}, true},
		{"any: site running", active(AnyEventKind), TrackerEventSnapshot{Active: []TrackerEvent{fl}}, true},
		{"any: personal running", active(AnyEventKind), TrackerEventSnapshot{Active: []TrackerEvent{pfl}}, true},
		{"any: nothing running", active(AnyEventKind), TrackerEventSnapshot{}, false},
		{"any: perk only", active(AnyEventKind), TrackerEventSnapshot{HasFreeleechPerk: true}, false},
		{"any: just ended", active(AnyEventKind), TrackerEventSnapshot{Change: changed(fl, ActiveEventState, EndedEventState)}, false},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			got, err := checkEvents(t, c.trigger, &c.snapshot)
			if err != nil || got != c.want {
				t.Errorf("Check = %v, %v; want %v, nil", got, err, c.want)
			}
		})
	}
}

// "Will my downloads be free now?": the group perk, or any running freeleech event of either kind.
func TestHasFreeleechNode(t *testing.T) {
	cases := []struct {
		name     string
		snapshot TrackerEventSnapshot
		want     bool
	}{
		{"perk", TrackerEventSnapshot{HasFreeleechPerk: true}, true},
		{"site freeleech", TrackerEventSnapshot{Active: []TrackerEvent{runningEvent(1, FreeleechEvent)}}, true},
		{"personal freeleech", TrackerEventSnapshot{Active: []TrackerEvent{runningEvent(2, PersonalFreeleechEvent)}}, true},
		{"perk and event", TrackerEventSnapshot{HasFreeleechPerk: true, Active: []TrackerEvent{runningEvent(1, FreeleechEvent)}}, true},
		{"neither", TrackerEventSnapshot{}, false},
		{"just ended", TrackerEventSnapshot{Change: changed(runningEvent(1, FreeleechEvent), ActiveEventState, EndedEventState)}, false},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			got, err := checkEvents(t, hasFreeleech, &c.snapshot)
			if err != nil || got != c.want {
				t.Errorf("Check = %v, %v; want %v, nil", got, err, c.want)
			}
		})
	}
}

// Conditions can't be answered without tracker events: that's missing data, not "no freeleech".
func TestEventConditionsNeedTrackerEvents(t *testing.T) {
	for _, trigger := range []Trigger{hasFreeleech, active(FreeleechEvent), logic(Not, hasFreeleech)} {
		if _, err := checkEvents(t, trigger, nil); !errors.Is(err, ErrMissingAutomationData) {
			t.Errorf("%+v on a plain env: err = %v, want ErrMissingAutomationData", trigger, err)
		}
		if _, err := checkOn(t, trigger, NewEmptyEnv()); !errors.Is(err, ErrMissingAutomationData) {
			t.Errorf("%+v on an empty env: err = %v, want ErrMissingAutomationData", trigger, err)
		}
	}
}

// Event nodes combine with metrics and logic like any other node.
func TestEventNodesCombine(t *testing.T) {
	fl := runningEvent(1, FreeleechEvent)
	start := TrackerEventSnapshot{Change: changed(fl, ScheduledEventState, ActiveEventState), Active: []TrackerEvent{fl}}
	none := TrackerEventSnapshot{}
	cases := []struct {
		name     string
		trigger  Trigger
		snapshot TrackerEventSnapshot
		want     bool
	}{
		{"started AND ratio holds", logic(And, started(FreeleechEvent), cmpLeaf(Ratio, Gt, "2")), start, true},
		{"started AND ratio fails", logic(And, started(FreeleechEvent), cmpLeaf(Ratio, Lt, "1")), start, false},
		{"started OR ended on a start", logic(Or, started(FreeleechEvent), ended(FreeleechEvent)), start, true},
		{"started AND ended", logic(And, started(FreeleechEvent), ended(FreeleechEvent)), start, false},
		{"NOT has_freeleech, nothing running", logic(Not, hasFreeleech), none, true},
		{"NOT has_freeleech, running", logic(Not, hasFreeleech), start, false},
		{"NOT event_active AND tokens", logic(And, logic(Not, active(PersonalFreeleechEvent)), cmpLeaf(Tokens, Eq, "7")), start, true},
		{"has_freeleech beside a change", logic(And, hasFreeleech, changeOf("1d", cmpLeaf(Tokens, Eq, "0"))), start, true},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			got, err := checkEvents(t, c.trigger, &c.snapshot)
			if err != nil || got != c.want {
				t.Errorf("Check = %v, %v; want %v, nil", got, err, c.want)
			}
		})
	}
}

// The attached tracker events stay with every env derived from it, including older points
// looked up by a change node.
func TestWithTrackerEventsKeepsEventsOnOlderPoints(t *testing.T) {
	old := checkPoint()
	old.Timestamp = checkTime.Add(-48 * time.Hour)
	data := &fakeData{points: []DataPoint{old, checkPoint()}}
	snapshot := TrackerEventSnapshot{HasFreeleechPerk: true, Active: []TrackerEvent{runningEvent(1, FreeleechEvent)}}
	env := WithTrackerEvents(NewEnv(checkPoint(), 1, checkTime, data.get), snapshot)

	older, err := env.GetEnv(checkTime.Add(-24 * time.Hour))
	if err != nil {
		t.Fatalf("GetEnv: %v", err)
	}
	got, err := older.TrackerEvents()
	if err != nil || !reflect.DeepEqual(got, snapshot) {
		t.Errorf("older env TrackerEvents = %+v, %v; want %+v", got, err, snapshot)
	}
	ts, err := older.Metric(Time)
	if err != nil || !ts.(time.Time).Equal(old.Timestamp) {
		t.Errorf("older env time = %v, %v; want %v", ts, err, old.Timestamp)
	}
	if v, err := env.Metric(Tokens); err != nil || v != 7 {
		t.Errorf("wrapped env tokens = %v, %v; want the point's 7", v, err)
	}
}

// A plain env has no tracker events, and says so rather than returning an empty snapshot.
func TestPlainEnvHasNoTrackerEvents(t *testing.T) {
	for name, env := range map[string]Env{
		"NewEnv":      NewEnv(checkPoint(), 1, checkTime, (&fakeData{}).get),
		"NewEmptyEnv": NewEmptyEnv(),
	} {
		if _, err := env.TrackerEvents(); !errors.Is(err, ErrMissingAutomationData) {
			t.Errorf("%s TrackerEvents err = %v, want ErrMissingAutomationData", name, err)
		}
	}
}

// Event nodes print back as the trigger that was posted, with only the fields they take.
func TestEventNodesToTrigger(t *testing.T) {
	for _, trigger := range []Trigger{started(FreeleechEvent), ended(PersonalFreeleechEvent), active(FreeleechEvent), started(AnyEventKind), active(AnyEventKind), hasFreeleech} {
		node, err := trigger.ToNode()
		if err != nil {
			t.Fatalf("ToNode(%+v): %v", trigger, err)
		}
		if got := node.ToTrigger(); !reflect.DeepEqual(got, trigger) {
			t.Errorf("ToTrigger = %+v, want %+v", got, trigger)
		}
	}
}
