package service

import (
	"slices"
	"strconv"
	"testing"
	"time"

	"github.com/TrackerSquared/TrackerSquared/internal/domain"
)

// Automations react to tracker events. A start or end runs every automation linked to the
// tracker once, after commit, whether it came from the scheduled check, ingestion or a manual
// write with trigger_events=true. The freeleech conditions also hold in datapoint and timed runs.

var (
	startedTrigger = domain.Trigger{Operator: domain.EventStarted, Kind: domain.FreeleechEvent}
	endedTrigger   = domain.Trigger{Operator: domain.EventEnded, Kind: domain.FreeleechEvent}
	activeTrigger  = domain.Trigger{Operator: domain.EventActive, Kind: domain.FreeleechEvent}
	hasFLTrigger   = domain.Trigger{Operator: domain.HasFreeleech}
	trueTrigger    = domain.Trigger{Operator: domain.True}
)

// eventAutos is one automation per event node, plus a TRUE probe that fires on any evaluation.
type eventAutos struct {
	started, ended, active, hasFL, probe *domain.Automation
}

func (a *testApp) addEventAutomations(trackerSlug string) eventAutos {
	a.t.Helper()
	return eventAutos{
		started: a.addAutomationFor(trackerSlug, startedTrigger, 0),
		ended:   a.addAutomationFor(trackerSlug, endedTrigger, 0),
		active:  a.addAutomationFor(trackerSlug, activeTrigger, 0),
		hasFL:   a.addAutomationFor(trackerSlug, hasFLTrigger, 0),
		probe:   a.addAutomationFor(trackerSlug, trueTrigger, 0),
	}
}

// firedBy counts the actions dispatched by an automation.
func (a *testApp) firedBy(auto *domain.Automation) int {
	a.t.Helper()
	n := 0
	for _, action := range a.dispatched.Actions() {
		if action.Payload["automation_id"] == strconv.FormatInt(auto.ID, 10) {
			n++
		}
	}
	return n
}

// fireOrder lists the automation ids of every dispatched action, in order.
func (a *testApp) fireOrder() []string {
	a.t.Helper()
	ids := []string{}
	for _, action := range a.dispatched.Actions() {
		ids = append(ids, action.Payload["automation_id"])
	}
	return ids
}

type fired struct{ started, ended, active, hasFL, probe int }

func (a *testApp) firedEach(autos eventAutos) fired {
	a.t.Helper()
	return fired{a.firedBy(autos.started), a.firedBy(autos.ended), a.firedBy(autos.active), a.firedBy(autos.hasFL), a.firedBy(autos.probe)}
}

// nowSecond is the current time to the second; at(h) is that plus h hours.
func nowSecond() time.Time { return time.Now().UTC().Truncate(time.Second) }

func at(now time.Time, h float64) time.Time {
	return now.Add(time.Duration(h * float64(time.Hour)))
}

func (a *testApp) createEvent(trackerSlug string, kind domain.TrackerEventKind, start, end time.Time, triggerEvents bool) *domain.TrackerEvent {
	a.t.Helper()
	ev := &domain.TrackerEvent{TrackerSlug: trackerSlug, Kind: kind, StartsAt: start, EndsAt: end}
	if err := a.trackerEvents.Create(a.ctx, ev, triggerEvents); err != nil {
		a.t.Fatalf("create event: %v", err)
	}
	return ev
}

func (a *testApp) checkEvents(now time.Time) {
	a.t.Helper()
	if err := a.trackerEvents.Check(a.ctx, now); err != nil {
		a.t.Fatalf("Check: %v", err)
	}
}

// ---- the scheduled check ----

// A scheduled event starting and later ending fires started once and ended once, however often
// the check runs. The conditions are true in the start's run and false in the end's.
func TestCheckFiresStartAndEndOnce(t *testing.T) {
	a := newTestApp(t, withRecordingDispatcher())
	a.seedTracker("abc", true)
	autos := a.addEventAutomations("abc")
	now := nowSecond()
	a.createEvent("abc", domain.FreeleechEvent, at(now, 1), at(now, 3), true)
	if got := a.firedEach(autos); got != (fired{}) {
		t.Fatalf("creating a scheduled event fired %+v, want nothing", got)
	}

	a.checkEvents(at(now, 2))
	if got, want := a.firedEach(autos), (fired{started: 1, active: 1, hasFL: 1, probe: 1}); got != want {
		t.Errorf("after the start: fired %+v, want %+v", got, want)
	}
	a.checkEvents(at(now, 2))
	if got, want := a.firedEach(autos), (fired{started: 1, active: 1, hasFL: 1, probe: 1}); got != want {
		t.Errorf("a second check fired again: %+v, want %+v", got, want)
	}

	a.checkEvents(at(now, 4))
	if got, want := a.firedEach(autos), (fired{started: 1, ended: 1, active: 1, hasFL: 1, probe: 2}); got != want {
		t.Errorf("after the end: fired %+v, want %+v", got, want)
	}
	a.checkEvents(at(now, 5))
	if got, want := a.firedEach(autos), (fired{started: 1, ended: 1, active: 1, hasFL: 1, probe: 2}); got != want {
		t.Errorf("a check after the end fired again: %+v, want %+v", got, want)
	}
}

// An event whose whole window passed between checks (e.g. while the app was off) still starts
// and then ends: started runs first, with the event counted as running, then ended.
func TestCheckSkippedWindowFiresStartedThenEnded(t *testing.T) {
	a := newTestApp(t, withRecordingDispatcher())
	a.seedTracker("abc", true)
	autos := a.addEventAutomations("abc")
	now := nowSecond()
	a.createEvent("abc", domain.FreeleechEvent, at(now, 1), at(now, 2), false)

	a.checkEvents(at(now, 3))
	if got, want := a.firedEach(autos), (fired{started: 1, ended: 1, active: 1, hasFL: 1, probe: 2}); got != want {
		t.Errorf("fired %+v, want %+v", got, want)
	}
	order := a.fireOrder()
	startedAt := slices.Index(order, strconv.FormatInt(autos.started.ID, 10))
	endedAt := slices.Index(order, strconv.FormatInt(autos.ended.ID, 10))
	if startedAt < 0 || endedAt < 0 || startedAt > endedAt {
		t.Errorf("fire order %v: want started (%d) before ended (%d)", order, autos.started.ID, autos.ended.ID)
	}

	a.checkEvents(at(now, 4))
	if got := len(a.dispatched.Actions()); got != 6 {
		t.Errorf("%d actions after another check, want still 6", got)
	}
}

// The two runs of a skipped window are separate evaluations, so an automation's cooldown
// started by the first holds in the second.
func TestCheckSkippedWindowRespectsCooldown(t *testing.T) {
	a := newTestApp(t, withRecordingDispatcher())
	a.seedTracker("abc", true)
	either := a.addAutomationFor("abc", group(domain.Or, startedTrigger, endedTrigger), 3600)
	now := nowSecond()
	a.createEvent("abc", domain.FreeleechEvent, at(now, 1), at(now, 2), false)

	a.checkEvents(at(now, 3))
	if got := a.firedBy(either); got != 1 {
		t.Errorf("started OR ended with a 1h cooldown fired %d times, want 1", got)
	}
}

// Inactive trackers' events still move, but fire nothing.
func TestCheckInactiveTrackerFiresNothing(t *testing.T) {
	a := newTestApp(t, withRecordingDispatcher())
	a.seedTracker("abc", false)
	autos := a.addEventAutomations("abc")
	now := nowSecond()
	ev := a.createEvent("abc", domain.FreeleechEvent, at(now, 1), at(now, 3), false)

	a.checkEvents(at(now, 2))
	a.checkEvents(at(now, 4))
	if got := a.firedEach(autos); got != (fired{}) {
		t.Errorf("fired %+v on an inactive tracker, want nothing", got)
	}
	stored, err := a.trackerEvents.Get(a.ctx, ev.ID)
	if err != nil || stored.State != domain.EndedEventState {
		t.Errorf("event = %+v, %v; want it ended anyway", stored, err)
	}
}

// Automations of other trackers aren't run by this tracker's events.
func TestCheckFiresOnlyThisTrackersAutomations(t *testing.T) {
	a := newTestApp(t, withRecordingDispatcher())
	a.seedTracker("abc", true)
	a.seedTracker("def", true)
	other := a.addEventAutomations("def")
	now := nowSecond()
	a.createEvent("abc", domain.FreeleechEvent, at(now, 1), at(now, 3), false)

	a.checkEvents(at(now, 2))
	a.checkEvents(at(now, 4))
	if got := a.firedEach(other); got != (fired{}) {
		t.Errorf("another tracker's automations fired %+v, want nothing", got)
	}
}

// ---- manual writes ----

// A manual write that starts or ends an event fires automations only with trigger_events=true.
// Writes that don't start or end anything run no evaluation at all.
func TestManualWritesHonourTriggerEvents(t *testing.T) {
	cases := []struct {
		name string
		// write runs the manual change under test; seeding is done with trigger_events=false
		write func(a *testApp, now time.Time, triggerEvents bool) error
		// want is what fires with trigger_events=true; false always fires nothing
		want fired
	}{
		{"create running", func(a *testApp, now time.Time, flag bool) error {
			return a.trackerEvents.Create(a.ctx, &domain.TrackerEvent{TrackerSlug: "abc", Kind: domain.FreeleechEvent, StartsAt: at(now, -1), EndsAt: at(now, 24)}, flag)
		}, fired{started: 1, active: 1, hasFL: 1, probe: 1}},
		{"create scheduled", func(a *testApp, now time.Time, flag bool) error {
			return a.trackerEvents.Create(a.ctx, &domain.TrackerEvent{TrackerSlug: "abc", Kind: domain.FreeleechEvent, StartsAt: at(now, 1), EndsAt: at(now, 24)}, flag)
		}, fired{}},
		{"create in the past", func(a *testApp, now time.Time, flag bool) error {
			return a.trackerEvents.Create(a.ctx, &domain.TrackerEvent{TrackerSlug: "abc", Kind: domain.FreeleechEvent, StartsAt: at(now, -24), EndsAt: at(now, -1)}, flag)
		}, fired{}},
		{"start a scheduled event now", func(a *testApp, now time.Time, flag bool) error {
			ev := a.createEvent("abc", domain.FreeleechEvent, at(now, 1), at(now, 24), false)
			ev.StartsAt = now
			return a.trackerEvents.Update(a.ctx, ev, flag)
		}, fired{started: 1, active: 1, hasFL: 1, probe: 1}},
		{"end a running event now", func(a *testApp, now time.Time, flag bool) error {
			ev := a.createEvent("abc", domain.FreeleechEvent, at(now, -1), at(now, 24), false)
			ev.EndsAt = now
			return a.trackerEvents.Update(a.ctx, ev, flag)
		}, fired{ended: 1, probe: 1}},
		{"extend a running event", func(a *testApp, now time.Time, flag bool) error {
			ev := a.createEvent("abc", domain.FreeleechEvent, at(now, -1), at(now, 24), false)
			ev.EndsAt = at(now, 48)
			return a.trackerEvents.Update(a.ctx, ev, flag)
		}, fired{}},
		{"move a scheduled event", func(a *testApp, now time.Time, flag bool) error {
			ev := a.createEvent("abc", domain.FreeleechEvent, at(now, 1), at(now, 24), false)
			ev.StartsAt = at(now, 2)
			return a.trackerEvents.Update(a.ctx, ev, flag)
		}, fired{}},
		{"delete a running event", func(a *testApp, now time.Time, flag bool) error {
			ev := a.createEvent("abc", domain.FreeleechEvent, at(now, -1), at(now, 24), false)
			return a.trackerEvents.Delete(a.ctx, ev.ID, flag)
		}, fired{ended: 1, probe: 1}},
		{"delete a scheduled event", func(a *testApp, now time.Time, flag bool) error {
			ev := a.createEvent("abc", domain.FreeleechEvent, at(now, 1), at(now, 24), false)
			return a.trackerEvents.Delete(a.ctx, ev.ID, flag)
		}, fired{}},
		{"delete an ended event", func(a *testApp, now time.Time, flag bool) error {
			ev := a.createEvent("abc", domain.FreeleechEvent, at(now, -24), at(now, -1), false)
			return a.trackerEvents.Delete(a.ctx, ev.ID, flag)
		}, fired{}},
	}
	for _, c := range cases {
		for _, flag := range []bool{true, false} {
			t.Run(c.name+" trigger_events="+strconv.FormatBool(flag), func(t *testing.T) {
				a := newTestApp(t, withRecordingDispatcher())
				a.seedTracker("abc", true)
				autos := a.addEventAutomations("abc")
				if err := c.write(a, nowSecond(), flag); err != nil {
					t.Fatalf("write: %v", err)
				}
				want := c.want
				if !flag {
					want = fired{}
				}
				if got := a.firedEach(autos); got != want {
					t.Errorf("fired %+v, want %+v", got, want)
				}
			})
		}
	}
}

// A deleted running event no longer counts as running in the end's run.
func TestManualDeleteOfRunningEventEndsFreeleech(t *testing.T) {
	a := newTestApp(t, withRecordingDispatcher())
	a.seedTracker("abc", true)
	endedNoFL := a.addAutomationFor("abc", group(domain.And, endedTrigger, group(domain.Not, hasFLTrigger)), 0)
	now := nowSecond()
	ev := a.createEvent("abc", domain.FreeleechEvent, at(now, -1), at(now, 24), false)

	if err := a.trackerEvents.Delete(a.ctx, ev.ID, true); err != nil {
		t.Fatalf("Delete: %v", err)
	}
	if got := a.firedBy(endedNoFL); got != 1 {
		t.Errorf("ended AND NOT has_freeleech fired %d times, want 1", got)
	}
}

// The tracker_event notification actions go through Update, so they honour their own
// trigger_events payload.
func TestTrackerEventActionFiresAutomations(t *testing.T) {
	a := newTestApp(t, withRecordingDispatcher())
	a.seedTracker("abc", true)
	autos := a.addEventAutomations("abc")
	now := nowSecond()
	ev := a.createEvent("abc", domain.FreeleechEvent, at(now, -1), at(now, 24), false)

	action := domain.NewEndTrackerEventFunction(ev.ID)
	if err := a.trackerEvents.Execute(a.ctx, &action); err != nil {
		t.Fatalf("Execute: %v", err)
	}
	if got, want := a.firedEach(autos), (fired{ended: 1, probe: 1}); got != want {
		t.Errorf("fired %+v, want %+v", got, want)
	}
}

// ---- what an event run sees ----

// An event run evaluates against the tracker's latest datapoint and buffer ratio, so event
// nodes combine with metric conditions.
func TestEventRunUsesLatestDataPoint(t *testing.T) {
	cases := []struct {
		name    string
		points  []float64 // ratios of the seeded points, oldest first
		trigger domain.Trigger
		want    int
	}{
		{"latest ratio holds", []float64{3, 0.5}, group(domain.And, startedTrigger, leaf(domain.Ratio, domain.Lt, "1")), 1},
		{"only an older ratio holds", []float64{0.5, 3}, group(domain.And, startedTrigger, leaf(domain.Ratio, domain.Lt, "1")), 0},
		{"no datapoints, event only", nil, startedTrigger, 1},
		{"no datapoints, with a metric", nil, group(domain.And, startedTrigger, leaf(domain.Ratio, domain.Lt, "1")), 0},
		{"metric-only automation", []float64{0.5}, leaf(domain.Ratio, domain.Lt, "1"), 1},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			a := newTestApp(t, withRecordingDispatcher())
			a.seedTracker("abc", true)
			for i, ratio := range c.points {
				dp := evalPoint("abc")
				dp.Timestamp = baseTime.Add(time.Duration(i) * time.Hour)
				dp.Upload = new(int64(ratio * 1000))
				a.seedPoint(dp)
			}
			auto := a.addAutomationFor("abc", c.trigger, 0)
			now := nowSecond()
			a.createEvent("abc", domain.FreeleechEvent, at(now, -1), at(now, 24), true)
			if got := a.firedBy(auto); got != c.want {
				t.Errorf("fired %d, want %d", got, c.want)
			}
		})
	}
}

// evalPoint's buffer at a 0.4 buffer ratio is 3000 / 0.4 - 1000 = 6500.
func TestEventRunUsesTrackerBufferRatio(t *testing.T) {
	a := newTestApp(t, withRecordingDispatcher())
	a.seedTrackerWithBufferRatio("lst", 0.4)
	a.seedPoint(evalPoint("lst"))
	auto := a.addAutomationFor("lst", group(domain.And, startedTrigger, leaf(domain.Buffer, domain.Eq, "6500")), 0)
	now := nowSecond()
	a.createEvent("lst", domain.FreeleechEvent, at(now, -1), at(now, 24), true)
	if got := a.firedBy(auto); got != 1 {
		t.Errorf("fired %d, want 1", got)
	}
}

// Only the event's own kind starts: a personal freeleech doesn't fire a site freeleech node,
// though it does make has_freeleech true.
func TestEventRunMatchesKind(t *testing.T) {
	a := newTestApp(t, withRecordingDispatcher())
	a.seedTracker("abc", true)
	autos := a.addEventAutomations("abc")
	personal := a.addAutomationFor("abc", domain.Trigger{Operator: domain.EventStarted, Kind: domain.PersonalFreeleechEvent}, 0)
	now := nowSecond()
	a.createEvent("abc", domain.PersonalFreeleechEvent, at(now, -1), at(now, 24), true)

	if got, want := a.firedEach(autos), (fired{hasFL: 1, probe: 1}); got != want {
		t.Errorf("fired %+v, want %+v", got, want)
	}
	if got := a.firedBy(personal); got != 1 {
		t.Errorf("personal started fired %d, want 1", got)
	}
}

// "any" kind nodes react to either kind's start and end, and count either kind as running.
func TestEventRunMatchesAnyKind(t *testing.T) {
	a := newTestApp(t, withRecordingDispatcher())
	a.seedTracker("abc", true)
	anyStarted := a.addAutomationFor("abc", domain.Trigger{Operator: domain.EventStarted, Kind: domain.AnyEventKind}, 0)
	anyEnded := a.addAutomationFor("abc", domain.Trigger{Operator: domain.EventEnded, Kind: domain.AnyEventKind}, 0)
	anyActive := a.addAutomationFor("abc", domain.Trigger{Operator: domain.EventActive, Kind: domain.AnyEventKind}, 0)
	now := nowSecond()

	site := a.createEvent("abc", domain.FreeleechEvent, at(now, -1), at(now, 24), true)
	a.createEvent("abc", domain.PersonalFreeleechEvent, at(now, -1), at(now, 24), true)
	if got := a.firedBy(anyStarted); got != 2 {
		t.Errorf("any started fired %d, want 2 (site, then personal)", got)
	}
	if got := a.firedBy(anyActive); got != 2 {
		t.Errorf("any ongoing fired %d, want 2 (in each start's run)", got)
	}

	if err := a.trackerEvents.Delete(a.ctx, site.ID, true); err != nil {
		t.Fatalf("Delete: %v", err)
	}
	if got := a.firedBy(anyEnded); got != 1 {
		t.Errorf("any ended fired %d, want 1", got)
	}
	if got := a.firedBy(anyActive); got != 3 {
		t.Errorf("any ongoing fired %d after the site event ended, want 3: personal is still running", got)
	}
}

// ---- conditions in datapoint and timed runs ----

// seedTrackerWithGroups creates a tracker whose definition has User (1), Power (2, freeleech)
// and Elite (3) groups, with the user in group (none when empty).
func (a *testApp) seedTrackerWithGroups(slug, current string) *domain.Tracker {
	a.t.Helper()
	a.addDefinition(&domain.Definition{
		Slug: slug, Name: "tracker " + slug, DefaultURLs: []string{"https://" + slug + ".example"},
		UserGroups: []domain.UserGroup{
			{Name: "User", Tier: 1},
			{Name: "Power", Tier: 2, Unlocks: []domain.Unlock{{Type: domain.FreeleechUnlock}}},
			{Name: "Elite", Tier: 3},
		},
	})
	tr := a.seedTracker(slug, true)
	if current != "" {
		if _, err := a.groups.IngestGroup(a.ctx, current, tr, baseTime); err != nil {
			a.t.Fatalf("IngestGroup: %v", err)
		}
	}
	return a.mustTracker(slug)
}

// The perk is held in the group that unlocks freeleech and any better one.
func TestHasFreeleechFromGroupPerk(t *testing.T) {
	cases := []struct {
		group string
		want  int
	}{
		{"", 0},
		{"User", 0},
		{"Power", 1},
		{"Elite", 1},
	}
	for _, c := range cases {
		t.Run("group "+c.group, func(t *testing.T) {
			a := newTestApp(t, withRecordingDispatcher())
			a.seedTrackerWithGroups("grp", c.group)
			auto := a.addAutomationFor("grp", hasFLTrigger, 0)
			if got := a.evaluate(evalPoint("grp")); got != c.want || a.firedBy(auto) != c.want {
				t.Errorf("dispatched %d, want %d", got, c.want)
			}
		})
	}
}

// Datapoint runs see the tracker's running events, and only that tracker's.
func TestDatapointRunSeesRunningEvents(t *testing.T) {
	a := newTestApp(t, withRecordingDispatcher())
	a.seedTracker("abc", true)
	a.seedTracker("def", true)
	activeAbc := a.addAutomationFor("abc", group(domain.And, activeTrigger, leaf(domain.Ratio, domain.Gt, "2")), 0)
	hasFLAbc := a.addAutomationFor("abc", hasFLTrigger, 0)
	startedAbc := a.addAutomationFor("abc", startedTrigger, 0)
	activeDef := a.addAutomationFor("def", activeTrigger, 0)
	noFLDef := a.addAutomationFor("def", group(domain.Not, hasFLTrigger), 0)

	a.evaluate(evalPoint("abc"))
	if a.firedBy(activeAbc) != 0 || a.firedBy(hasFLAbc) != 0 {
		t.Fatalf("conditions fired before any event")
	}

	now := nowSecond()
	a.createEvent("abc", domain.FreeleechEvent, at(now, -1), at(now, 24), false)
	a.evaluate(evalPoint("abc"))
	a.evaluate(evalPoint("def"))
	if got := a.firedBy(activeAbc); got != 1 {
		t.Errorf("event_active AND ratio fired %d on abc, want 1", got)
	}
	if got := a.firedBy(hasFLAbc); got != 1 {
		t.Errorf("has_freeleech fired %d on abc, want 1", got)
	}
	if got := a.firedBy(startedAbc); got != 0 {
		t.Errorf("event_started fired %d in a datapoint run, want 0", got)
	}
	if got := a.firedBy(activeDef); got != 0 {
		t.Errorf("event_active fired %d on def from abc's event, want 0", got)
	}
	if got := a.firedBy(noFLDef); got != 1 {
		t.Errorf("NOT has_freeleech fired %d on def, want 1", got)
	}
}

// A trigger_time automation is evaluated against the tracker's latest datapoint, buffer ratio
// and running events when its time comes.
func TestTimedRunSeesTrackerData(t *testing.T) {
	past := time.Now().UTC().Add(-time.Hour).Format(time.RFC3339)
	timeLeaf := leaf(domain.TriggerTime, domain.GtEq, past)
	cases := []struct {
		name    string
		trigger domain.Trigger
		event   bool
		want    int
	}{
		{"ratio holds", group(domain.And, timeLeaf, leaf(domain.Ratio, domain.Gt, "2")), false, 1},
		{"ratio fails", group(domain.And, timeLeaf, leaf(domain.Ratio, domain.Lt, "1")), false, 0},
		{"buffer at the tracker's ratio", group(domain.And, timeLeaf, leaf(domain.Buffer, domain.Eq, "6500")), false, 1},
		{"has_freeleech while running", group(domain.And, timeLeaf, hasFLTrigger), true, 1},
		{"has_freeleech with nothing running", group(domain.And, timeLeaf, hasFLTrigger), false, 0},
		{"event_started never in a timed run", group(domain.And, timeLeaf, startedTrigger), true, 0},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			a := newTestApp(t, withRecordingDispatcher())
			a.seedTrackerWithBufferRatio("lst", 0.4)
			a.seedPoint(evalPoint("lst"))
			if c.event {
				now := nowSecond()
				a.createEvent("lst", domain.FreeleechEvent, at(now, -1), at(now, 24), false)
			}
			auto := a.addAutomationFor("lst", c.trigger, 0)
			a.runJobs()
			if got := a.firedBy(auto); got != c.want {
				t.Errorf("fired %d, want %d", got, c.want)
			}
		})
	}
}
