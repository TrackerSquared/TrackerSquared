package service

import (
	"encoding/json"
	"fmt"
	"github.com/TrackerSquared/TrackerSquared/internal/domain"
	"strconv"
	"testing"
	"time"
)

func notifyAction() domain.Action {
	return domain.Action{Type: domain.NotifAction, Target: domain.SendNotif, Payload: map[string]string{"title": "hi"}}
}

func leaf(metric domain.Metric, op domain.Operator, amount string) domain.Trigger {
	return domain.Trigger{Operator: op, Metric: metric, Amount: &amount}
}

func group(op domain.Operator, triggers ...domain.Trigger) domain.Trigger {
	return domain.Trigger{Operator: op, Triggers: triggers}
}

// mustNode parses a trigger into its node tree, failing the test when it isn't valid.
func mustNode(t *testing.T, trigger domain.Trigger) domain.TriggerNode {
	t.Helper()
	n, err := trigger.ToNode()
	if err != nil {
		js, _ := json.Marshal(trigger)
		t.Fatalf("ToNode(%s): %v", js, err)
	}
	return n
}

// addAutomationFor creates an enabled automation linked to trackerSlug that sends one
// notification action.
func (a *testApp) addAutomationFor(trackerSlug string, trigger domain.Trigger, cooldownSeconds int) *domain.Automation {
	a.t.Helper()
	auto := &domain.Automation{Name: "auto", IsEnabled: true, CooldownSeconds: cooldownSeconds, Trigger: mustNode(a.t, trigger), Actions: domain.Actions{notifyAction()}}
	if err := a.automations.AddAutomation(a.ctx, auto, []string{trackerSlug}); err != nil {
		a.t.Fatalf("AddAutomation: %v", err)
	}
	return auto
}

// evaluate runs every automation of dp's tracker against dp and returns how many actions
// were dispatched by it.
func (a *testApp) evaluate(dp *domain.DataPoint) int {
	a.t.Helper()
	before := len(a.dispatched.Actions())
	if err := a.evaluator.EvaluateDataPoint(a.ctx, dp, a.mustTracker(dp.TrackerSlug)); err != nil {
		a.t.Fatalf("EvaluateDataPoint: %v", err)
	}
	return len(a.dispatched.Actions()) - before
}

func (a *testApp) storedAutomation(id int64) *domain.Automation {
	a.t.Helper()
	auto, err := a.automations.GetAutomation(a.ctx, strconv.FormatInt(id, 10))
	if err != nil {
		a.t.Fatalf("GetAutomation: %v", err)
	}
	return auto
}

// evalPoint: ratio 3, buffer 2000, bonus 50.5, tokens 7.
func evalPoint(trackerSlug string) *domain.DataPoint {
	return &domain.DataPoint{
		TrackerSlug: trackerSlug, Timestamp: baseTime, DataSource: domain.APISource,
		Upload: new(int64(3000)), Download: new(int64(1000)), BonusPoints: new(50.5), Tokens: new(7),
	}
}

func compare(v, threshold float64, op domain.Operator) bool {
	switch op {
	case domain.Eq:
		return v == threshold
	case domain.NotEq:
		return v != threshold
	case domain.Lt:
		return v < threshold
	case domain.LtEq:
		return v <= threshold
	case domain.Gt:
		return v > threshold
	case domain.GtEq:
		return v >= threshold
	}
	panic("unknown operator " + op)
}

// Every metric with every comparison, against a threshold below, equal to and above the
// point's value: the automation fires exactly when "value op threshold" holds.
func TestEvaluatorMetricOperators(t *testing.T) {
	metrics := []struct {
		metric     domain.Metric
		value      float64
		thresholds []string
	}{
		{domain.Ratio, 3, []string{"2.5", "3", "3.5"}},
		{domain.Buffer, 2000, []string{"1999", "2000", "2001"}},
		{domain.BonusPoints, 50.5, []string{"50", "50.5", "51"}},
		{domain.Tokens, 7, []string{"6", "7", "8"}},
	}
	ops := []domain.Operator{domain.Eq, domain.NotEq, domain.Lt, domain.LtEq, domain.Gt, domain.GtEq}
	for _, m := range metrics {
		t.Run(string(m.metric), func(t *testing.T) {
			a := newTestApp(t, withRecordingDispatcher())
			tr := a.seedTracker("evl", true)
			for _, op := range ops {
				for _, thr := range m.thresholds {
					auto := a.addAutomationFor(tr.Slug, leaf(m.metric, op, thr), 0)
					threshold, _ := strconv.ParseFloat(thr, 64)
					want := 0
					if compare(m.value, threshold, op) {
						want = 1
					}
					if got := a.evaluate(evalPoint(tr.Slug)); got != want {
						t.Errorf("%s %s %s with value %v: dispatched %d, want %d", m.metric, op, thr, m.value, got, want)
					}
					if err := a.automations.DeleteAutomation(a.ctx, strconv.FormatInt(auto.ID, 10)); err != nil {
						t.Fatalf("DeleteAutomation: %v", err)
					}
				}
			}
		})
	}
}

// seedTrackerWithBufferRatio creates a tracker whose definition sets a buffer ratio.
func (a *testApp) seedTrackerWithBufferRatio(slug string, ratio float64) *domain.Tracker {
	a.t.Helper()
	a.addDefinition(&domain.Definition{Slug: slug, Name: "tracker " + slug, DefaultURLs: []string{"https://" + slug + ".example"}, BufferRatio: &ratio})
	return a.seedTracker(slug, true)
}

// Buffer is worked out at the tracker's buffer ratio: evalPoint at 0.4 is
// 3000 / 0.4 - 1000 = 6500, not 2000.
func TestEvaluatorBufferUsesTrackerBufferRatio(t *testing.T) {
	cases := []struct {
		trigger domain.Trigger
		want    int
	}{
		{leaf(domain.Buffer, domain.Eq, "6500"), 1},
		{leaf(domain.Buffer, domain.Gt, "2000"), 1},
		{leaf(domain.Buffer, domain.Eq, "2000"), 0},
	}
	for _, c := range cases {
		t.Run(string(c.trigger.Operator)+" "+*c.trigger.Amount, func(t *testing.T) {
			a := newTestApp(t, withRecordingDispatcher())
			tr := a.seedTrackerWithBufferRatio("lst", 0.4)
			a.addAutomationFor(tr.Slug, c.trigger, 0)
			if got := a.evaluate(evalPoint(tr.Slug)); got != c.want {
				t.Errorf("dispatched %d, want %d", got, c.want)
			}
		})
	}
}

// Each tracker's automations use that tracker's buffer ratio.
func TestEvaluatorBufferRatioIsPerTracker(t *testing.T) {
	a := newTestApp(t, withRecordingDispatcher())
	lst := a.seedTrackerWithBufferRatio("lst", 0.4)
	plain := a.seedTracker("plain", true)
	a.addAutomationFor(lst.Slug, leaf(domain.Buffer, domain.Eq, "6500"), 0)
	a.addAutomationFor(plain.Slug, leaf(domain.Buffer, domain.Eq, "2000"), 0)
	if got := a.evaluate(evalPoint(lst.Slug)); got != 1 {
		t.Errorf("lst at 0.4: dispatched %d, want 1", got)
	}
	// No buffer ratio in the definition means 1.0.
	if got := a.evaluate(evalPoint(plain.Slug)); got != 1 {
		t.Errorf("tracker without a buffer ratio: dispatched %d, want 1", got)
	}
}

// A change in buffer compares both ends at the tracker's buffer ratio.
func TestEvaluatorBufferChangeUsesTrackerBufferRatio(t *testing.T) {
	a := newTestApp(t, withRecordingDispatcher())
	tr := a.seedTrackerWithBufferRatio("lst", 0.4)
	// Two days before: 2000 / 0.4 - 1000 = 4000; evalPoint is 6500, so up by 2500.
	a.seedPoint(&domain.DataPoint{TrackerSlug: tr.Slug, Timestamp: baseTime.Add(-48 * time.Hour), DataSource: domain.APISource, Upload: new(int64(2000)), Download: new(int64(1000))})
	a.addAutomationFor(tr.Slug, domain.Trigger{Operator: domain.Change, Amount: new("1d"), Triggers: domain.Triggers{leaf(domain.Buffer, domain.Eq, "2500")}}, 0)
	if got := a.evaluate(evalPoint(tr.Slug)); got != 1 {
		t.Errorf("dispatched %d, want 1 (buffer 4000 to 6500 at 0.4)", got)
	}
}

// Download 0 counts as ratio 0.
func TestEvaluatorZeroDownloadRatio(t *testing.T) {
	cases := []struct {
		trigger domain.Trigger
		want    int
	}{
		{leaf(domain.Ratio, domain.Lt, "1"), 1},
		{leaf(domain.Ratio, domain.Eq, "0"), 1},
		{leaf(domain.Ratio, domain.Gt, "0"), 0},
	}
	for _, c := range cases {
		t.Run(fmt.Sprintf("ratio %s %s", c.trigger.Operator, *c.trigger.Amount), func(t *testing.T) {
			a := newTestApp(t, withRecordingDispatcher())
			tr := a.seedTracker("evl", true)
			a.addAutomationFor(tr.Slug, c.trigger, 0)
			dp := &domain.DataPoint{TrackerSlug: tr.Slug, Timestamp: baseTime, DataSource: domain.APISource, Upload: new(int64(500)), Download: new(int64(0))}
			if got := a.evaluate(dp); got != c.want {
				t.Errorf("dispatched %d, want %d", got, c.want)
			}
		})
	}
}

// A trigger that can't be checked against the point never fires.
func TestEvaluatorUncheckableTriggerDoesNothing(t *testing.T) {
	cases := map[string]domain.Trigger{
		"ratio without download":  leaf(domain.Ratio, domain.Gt, "0"),
		"buffer without download": leaf(domain.Buffer, domain.Gt, "0"),
		"bonus missing":           leaf(domain.BonusPoints, domain.Gt, "-1"),
		"tokens missing":          leaf(domain.Tokens, domain.Gt, "-1"),
	}
	for name, trigger := range cases {
		t.Run(name, func(t *testing.T) {
			a := newTestApp(t, withRecordingDispatcher())
			tr := a.seedTracker("evl", true)
			a.addAutomationFor(tr.Slug, trigger, 0)
			dp := &domain.DataPoint{TrackerSlug: tr.Slug, Timestamp: baseTime, DataSource: domain.APISource, Upload: new(int64(500))}
			if got := a.evaluate(dp); got != 0 {
				t.Errorf("dispatched %d, want 0", got)
			}
		})
	}
}

func TestEvaluatorLogicalOperators(t *testing.T) {
	yes := leaf(domain.Tokens, domain.Gt, "0")
	no := leaf(domain.Tokens, domain.Gt, "100")
	cases := []struct {
		name    string
		trigger domain.Trigger
		want    int
	}{
		{"AND all true", group(domain.And, yes, yes), 1},
		{"AND one false", group(domain.And, yes, no), 0},
		{"OR one true", group(domain.Or, no, yes), 1},
		{"OR all false", group(domain.Or, no, no), 0},
		{"NOT false", group(domain.Not, no), 1},
		{"NOT true", group(domain.Not, yes), 0},
		{"AND of OR and NOT", group(domain.And, group(domain.Or, no, yes), group(domain.Not, no)), 1},
		{"OR of failing AND and NOT", group(domain.Or, group(domain.And, yes, no), group(domain.Not, yes)), 0},
		{"NOT of nested AND", group(domain.Not, group(domain.And, yes, no)), 1},
		{"empty AND is true", group(domain.And), 1},
		{"empty OR is true", group(domain.Or), 1},
		{"TRUE", domain.Trigger{Operator: domain.True}, 1},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			a := newTestApp(t, withRecordingDispatcher())
			tr := a.seedTracker("evl", true)
			a.addAutomationFor(tr.Slug, c.trigger, 0)
			if got := a.evaluate(evalPoint(tr.Slug)); got != c.want {
				t.Errorf("dispatched %d, want %d", got, c.want)
			}
		})
	}
}

// change compares the point with the tracker's backfilled state at least amount earlier.
func TestEvaluatorChange(t *testing.T) {
	setup := func(t *testing.T, trigger domain.Trigger) (*testApp, *domain.DataPoint) {
		a := newTestApp(t, withRecordingDispatcher())
		tr := a.seedTracker("evl", true)
		// two days ago: tokens 5, buffer 1000; twelve hours ago (too recent for 1d): tokens 11
		a.seedPoint(&domain.DataPoint{TrackerSlug: tr.Slug, Timestamp: baseTime.Add(-48 * time.Hour), DataSource: domain.APISource, Tokens: new(5), Upload: new(int64(2000)), Download: new(int64(1000))})
		a.seedPoint(&domain.DataPoint{TrackerSlug: tr.Slug, Timestamp: baseTime.Add(-12 * time.Hour), DataSource: domain.APISource, Tokens: new(11)})
		a.addAutomationFor(tr.Slug, trigger, 0)
		return a, evalPoint(tr.Slug) // tokens 7 -> 12 below, buffer 2000
	}
	change := func(amount string, child domain.Trigger) domain.Trigger {
		return domain.Trigger{Operator: domain.Change, Amount: &amount, Triggers: domain.Triggers{child}}
	}
	cases := []struct {
		name    string
		trigger domain.Trigger
		tokens  int
		want    int
	}{
		{"tokens gained at least 7 in a day", change("1d", leaf(domain.Tokens, domain.GtEq, "7")), 12, 1},
		{"tokens gained more than 7 in a day", change("1d", leaf(domain.Tokens, domain.Gt, "7")), 12, 0},
		{"buffer grew by 1000 in a day", change("1d", leaf(domain.Buffer, domain.Eq, "1000")), 12, 1},
		{"change inside AND", group(domain.And, change("1d", leaf(domain.Tokens, domain.GtEq, "7")), leaf(domain.Tokens, domain.Eq, "12")), 12, 1},
		{"nothing old enough", change("3d", leaf(domain.Tokens, domain.GtEq, "0")), 12, 0},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			a, dp := setup(t, c.trigger)
			dp.Tokens = new(c.tokens)
			if got := a.evaluate(dp); got != c.want {
				t.Errorf("dispatched %d, want %d", got, c.want)
			}
		})
	}
}

// A 1m change ("previous sync") compares the point with the tracker's previous hourly sync.
// Ingestion stores the point before evaluating it, so neither the point itself nor a
// near-duplicate from another source seconds earlier counts as the previous sync.
func TestEvaluatorChangeOverOneMinute(t *testing.T) {
	setup := func(t *testing.T, trigger domain.Trigger, tokens int, nearDuplicate bool) (*testApp, *domain.DataPoint) {
		a := newTestApp(t, withRecordingDispatcher())
		tr := a.seedTracker("evl", true)
		// two days ago: tokens 5; an hour ago (the previous sync): tokens 11, buffer 1900
		a.seedPoint(&domain.DataPoint{TrackerSlug: tr.Slug, Timestamp: baseTime.Add(-48 * time.Hour), DataSource: domain.APISource, Tokens: new(5), Upload: new(int64(2000)), Download: new(int64(1000))})
		a.seedPoint(&domain.DataPoint{TrackerSlug: tr.Slug, Timestamp: baseTime.Add(-time.Hour), DataSource: domain.APISource, Tokens: new(11), Upload: new(int64(2900)), Download: new(int64(1000))})
		if nearDuplicate {
			a.seedPoint(&domain.DataPoint{TrackerSlug: tr.Slug, Timestamp: baseTime.Add(-3 * time.Second), DataSource: domain.UserscriptSource, Tokens: new(tokens), Upload: new(int64(3000)), Download: new(int64(1000))})
		}
		a.addAutomationFor(tr.Slug, trigger, 0)
		dp := evalPoint(tr.Slug) // buffer 2000
		dp.Tokens = new(tokens)
		a.seedPoint(dp)
		return a, dp
	}
	change := func(amount string, child domain.Trigger) domain.Trigger {
		return domain.Trigger{Operator: domain.Change, Amount: &amount, Triggers: domain.Triggers{child}}
	}
	cases := []struct {
		name    string
		trigger domain.Trigger
		tokens  int
		want    int
	}{
		{"tokens up by more than 3 (15 - 11)", change("1m", leaf(domain.Tokens, domain.Gt, "3")), 15, 1},
		{"tokens up by only 3 (14 - 11)", change("1m", leaf(domain.Tokens, domain.Gt, "3")), 14, 0},
		{"not compared with the point two days ago (14 - 5)", change("1m", leaf(domain.Tokens, domain.GtEq, "9")), 14, 0},
		{"not compared with itself", change("1m", leaf(domain.Tokens, domain.Eq, "0")), 14, 0},
		{"buffer grew by 100", change("1m", leaf(domain.Buffer, domain.Eq, "100")), 11, 1},
		{"tokens went down", change("1m", leaf(domain.Tokens, domain.Lt, "0")), 8, 1},
		// the shape the frontend saves for "Previous sync": AND > change > AND > leaf
		{"MAM tokens increase", group(domain.And, change("1m", group(domain.And, leaf(domain.Tokens, domain.Gt, "3")))), 15, 1},
		{"next to a 1d change", group(domain.And, change("1m", leaf(domain.Tokens, domain.Eq, "4")), change("1d", leaf(domain.Tokens, domain.Eq, "10"))), 15, 1},
	}
	for _, c := range cases {
		for _, nearDup := range []bool{false, true} {
			name := c.name
			if nearDup {
				name += "/with near-duplicate"
			}
			t.Run(name, func(t *testing.T) {
				a, dp := setup(t, c.trigger, c.tokens, nearDup)
				if got := a.evaluate(dp); got != c.want {
					t.Errorf("dispatched %d, want %d", got, c.want)
				}
			})
		}
	}

	t.Run("first point for the tracker never fires", func(t *testing.T) {
		a := newTestApp(t, withRecordingDispatcher())
		tr := a.seedTracker("evl", true)
		a.addAutomationFor(tr.Slug, change("1m", leaf(domain.Tokens, domain.GtEq, "0")), 0)
		dp := evalPoint(tr.Slug)
		a.seedPoint(dp)
		if got := a.evaluate(dp); got != 0 {
			t.Errorf("dispatched %d with no previous sync, want 0", got)
		}
	})
}

func TestEvaluatorCooldown(t *testing.T) {
	a := newTestApp(t, withRecordingDispatcher())
	tr := a.seedTracker("evl", true)
	auto := a.addAutomationFor(tr.Slug, leaf(domain.Tokens, domain.Gt, "0"), 3600)

	recent := time.Now().UTC().Add(-time.Minute).Truncate(time.Second)
	if err := a.automationRepo.UpdateTrackerLastTriggered(a.ctx, auto.ID, tr.Slug, recent); err != nil {
		t.Fatalf("UpdateTrackerLastTriggered: %v", err)
	}
	if got := a.evaluate(evalPoint(tr.Slug)); got != 0 {
		t.Errorf("inside cooldown: dispatched %d, want 0", got)
	}
	if lt := a.storedAutomation(auto.ID).Trackers[0].LastTriggered; !lt.Equal(recent) {
		t.Errorf("inside cooldown: last_triggered = %v, want unchanged %v", lt, recent)
	}

	if err := a.automationRepo.UpdateTrackerLastTriggered(a.ctx, auto.ID, tr.Slug, time.Now().UTC().Add(-2*time.Hour)); err != nil {
		t.Fatalf("UpdateTrackerLastTriggered: %v", err)
	}
	before := time.Now().UTC().Truncate(time.Second)
	if got := a.evaluate(evalPoint(tr.Slug)); got != 1 {
		t.Errorf("after cooldown: dispatched %d, want 1", got)
	}
	if lt := a.storedAutomation(auto.ID).Trackers[0].LastTriggered; lt.Before(before) {
		t.Errorf("after firing: last_triggered = %v, want about now (%v)", lt, before)
	}
}

// The cooldown is per tracker: firing for one tracker doesn't hold back another.
func TestEvaluatorCooldownIsPerTracker(t *testing.T) {
	a := newTestApp(t, withRecordingDispatcher())
	t1, t2 := a.seedTracker("one", true), a.seedTracker("two", true)
	auto := &domain.Automation{Name: "both", IsEnabled: true, CooldownSeconds: 3600, Trigger: mustNode(t, leaf(domain.Tokens, domain.Gt, "0")), Actions: domain.Actions{notifyAction()}}
	if err := a.automations.AddAutomation(a.ctx, auto, []string{t1.Slug, t2.Slug}); err != nil {
		t.Fatalf("AddAutomation: %v", err)
	}
	if got := a.evaluate(evalPoint(t1.Slug)); got != 1 {
		t.Errorf("first tracker: dispatched %d, want 1", got)
	}
	if got := a.evaluate(evalPoint(t2.Slug)); got != 1 {
		t.Errorf("second tracker: dispatched %d, want 1", got)
	}
	if got := a.evaluate(evalPoint(t1.Slug)); got != 0 {
		t.Errorf("first tracker again: dispatched %d, want 0 (cooldown)", got)
	}
}

func TestEvaluatorDisabledNeverFires(t *testing.T) {
	a := newTestApp(t, withRecordingDispatcher())
	tr := a.seedTracker("evl", true)
	auto := &domain.Automation{Name: "off", IsEnabled: false, Trigger: mustNode(t, domain.Trigger{Operator: domain.True}), Actions: domain.Actions{notifyAction()}}
	if err := a.automations.AddAutomation(a.ctx, auto, []string{tr.Slug}); err != nil {
		t.Fatalf("AddAutomation: %v", err)
	}
	if got := a.evaluate(evalPoint(tr.Slug)); got != 0 {
		t.Errorf("dispatched %d, want 0", got)
	}
	if lt := a.storedAutomation(auto.ID).Trackers[0].LastTriggered; !lt.IsZero() {
		t.Errorf("last_triggered = %v, want never", lt)
	}
}

// Each action gets tracker_slug and automation_id unless it sets them itself, and the stored
// automation is left as it was.
func TestEvaluatorInjectsIDsWithoutOverwriting(t *testing.T) {
	a := newTestApp(t, withRecordingDispatcher())
	tr := a.seedTracker("evl", true)
	auto := &domain.Automation{
		Name: "ids", IsEnabled: true, Trigger: mustNode(t, domain.Trigger{Operator: domain.True}),
		Actions: domain.Actions{
			{Type: domain.NotifAction, Target: domain.SendNotif, Payload: map[string]string{"title": "plain"}},
			{Type: domain.NotifAction, Target: domain.SendNotif, Payload: map[string]string{"title": "own", "tracker_slug": "999"}},
			{Type: domain.NotifAction, Target: domain.SendNotif},
		},
	}
	if err := a.automations.AddAutomation(a.ctx, auto, []string{tr.Slug}); err != nil {
		t.Fatalf("AddAutomation: %v", err)
	}
	if got := a.evaluate(evalPoint(tr.Slug)); got != 3 {
		t.Fatalf("dispatched %d, want 3", got)
	}
	id, autoID := tr.Slug, strconv.FormatInt(auto.ID, 10)
	wantTracker := []string{id, "999", id}
	for i, act := range a.dispatched.Actions() {
		if act.Payload["tracker_slug"] != wantTracker[i] || act.Payload["automation_id"] != autoID {
			t.Errorf("action %d payload = %v, want tracker_slug %s and automation_id %s", i, act.Payload, wantTracker[i], autoID)
		}
	}
	stored := a.storedAutomation(auto.ID)
	if p := stored.Actions[0].Payload; len(p) != 1 || p["title"] != "plain" {
		t.Errorf("stored payload 0 = %v, want unchanged", p)
	}
	if p := stored.Actions[2].Payload; len(p) != 0 {
		t.Errorf("stored payload 2 = %v, want empty", p)
	}
}

// A trigger_time automation runs once when its time comes, then switches itself off and
// leaves no job behind.
func TestTriggerTimeAutomationFiresOnce(t *testing.T) {
	a := newTestApp(t, withRecordingDispatcher())
	tr := a.seedTracker("evl", true)
	at := time.Now().UTC().Add(-time.Hour).Format(time.RFC3339)
	auto := a.addAutomationFor(tr.Slug, leaf(domain.TriggerTime, domain.GtEq, at), 0)
	if n := a.rowCount("scheduled_jobs", "category = ?", domain.AutomationJob); n != 1 {
		t.Fatalf("automation jobs = %d, want 1", n)
	}

	a.runJobs()
	if n := len(a.dispatched.Actions()); n != 1 {
		t.Errorf("dispatched %d, want 1", n)
	}
	if a.storedAutomation(auto.ID).IsEnabled {
		t.Errorf("automation still enabled after its trigger time fired")
	}
	if n := a.rowCount("scheduled_jobs", "category = ?", domain.AutomationJob); n != 0 {
		t.Errorf("automation jobs = %d after firing, want 0", n)
	}

	a.runJobs()
	if got := a.evaluate(evalPoint(tr.Slug)); got != 0 || len(a.dispatched.Actions()) != 1 {
		t.Errorf("fired again: %d actions in total, want 1", len(a.dispatched.Actions()))
	}
}

func TestTriggerTimeAutomationWaitsForItsTime(t *testing.T) {
	a := newTestApp(t, withRecordingDispatcher())
	tr := a.seedTracker("evl", true)
	at := time.Now().UTC().Add(time.Hour).Truncate(time.Second)
	auto := a.addAutomationFor(tr.Slug, leaf(domain.TriggerTime, domain.GtEq, at.Format(time.RFC3339)), 0)

	jobs, err := a.jobs.GetJobs(a.ctx)
	if err != nil {
		t.Fatalf("GetJobs: %v", err)
	}
	if len(jobs) != 1 || !jobs[0].NextRun.Equal(at) || jobs[0].Payload["automation_id"] != strconv.FormatInt(auto.ID, 10) {
		t.Fatalf("jobs = %+v, want one job for automation %d at %v", jobs, auto.ID, at)
	}
	a.runJobs()
	if n := len(a.dispatched.Actions()); n != 0 {
		t.Errorf("dispatched %d before the trigger time, want 0", n)
	}
	if !a.storedAutomation(auto.ID).IsEnabled {
		t.Errorf("automation disabled before its trigger time")
	}
}

// A repeating (TRUE) automation keeps its cooldown when it is rescheduled: the job is due
// one cooldown after the most recent trigger across its trackers, not immediately.
func TestRepeatingAutomationRescheduleKeepsCooldown(t *testing.T) {
	a := newTestApp(t, withRecordingDispatcher())
	t1, t2 := a.seedTracker("one", true), a.seedTracker("two", true)
	auto := &domain.Automation{Name: "repeat", IsEnabled: true, CooldownSeconds: 3600, Trigger: mustNode(t, domain.Trigger{Operator: domain.True}), Actions: domain.Actions{notifyAction()}}
	if err := a.automations.AddAutomation(a.ctx, auto, []string{t1.Slug, t2.Slug}); err != nil {
		t.Fatalf("AddAutomation: %v", err)
	}
	now := time.Now().UTC().Truncate(time.Second)
	for id, ago := range map[string]time.Duration{t1.Slug: 10 * time.Minute, t2.Slug: 20 * time.Minute} {
		if err := a.automationRepo.UpdateTrackerLastTriggered(a.ctx, auto.ID, id, now.Add(-ago)); err != nil {
			t.Fatalf("UpdateTrackerLastTriggered: %v", err)
		}
	}

	stored := a.storedAutomation(auto.ID)
	stored.Name = "renamed"
	if err := a.automations.UpdateAutomation(a.ctx, stored, strconv.FormatInt(auto.ID, 10)); err != nil {
		t.Fatalf("UpdateAutomation: %v", err)
	}
	jobs, err := a.jobsRepo.GetJobsByCategory(a.ctx, domain.AutomationJob)
	if err != nil {
		t.Fatalf("GetJobsByCategory: %v", err)
	}
	// the most recent trigger sets the cooldown: 10 minutes ago + 1 hour
	want := now.Add(50 * time.Minute)
	if len(jobs) != 1 {
		t.Fatalf("jobs = %d, want 1", len(jobs))
	}
	if !jobs[0].NextRun.Equal(want) {
		t.Errorf("next_run = %v, want %v", jobs[0].NextRun, want)
	}
}
