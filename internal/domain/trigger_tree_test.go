package domain

import (
	"encoding/json"
	"errors"
	"os"
	"os/exec"
	"reflect"
	"testing"
	"time"
)

func cmpLeaf(metric Metric, op Operator, amount string) Trigger {
	return Trigger{Operator: op, Metric: metric, Amount: &amount}
}

func logic(op Operator, triggers ...Trigger) Trigger {
	return Trigger{Operator: op, Triggers: triggers}
}

func changeOf(amount string, child ...Trigger) Trigger {
	return Trigger{Operator: Change, Amount: &amount, Triggers: child}
}

var triggerAt = time.Date(2026, 5, 1, 12, 0, 0, 0, time.UTC)

// validTriggers is every shape an automation may use.
var validTriggers = map[string]Trigger{
	"ratio <":                           {Operator: Lt, Metric: Ratio, Amount: new("1")},
	"ratio >= fraction":                 {Operator: GtEq, Metric: Ratio, Amount: new("2.5")},
	"buffer > bytes":                    {Operator: Gt, Metric: Buffer, Amount: new("53687091200")},
	"bonus ==":                          {Operator: Eq, Metric: BonusPoints, Amount: new("50.5")},
	"tokens !=":                         {Operator: NotEq, Metric: Tokens, Amount: new("7")},
	"tokens <=":                         {Operator: LtEq, Metric: Tokens, Amount: new("7")},
	"TRUE":                              {Operator: True},
	"empty AND":                         logic(And),
	"empty OR":                          logic(Or),
	"AND of two":                        logic(And, cmpLeaf(Ratio, Lt, "1"), cmpLeaf(Tokens, Gt, "3")),
	"OR of NOT":                         logic(Or, logic(Not, cmpLeaf(Ratio, Lt, "1")), cmpLeaf(Tokens, Gt, "3")),
	"NOT":                               logic(Not, cmpLeaf(Ratio, Lt, "1")),
	"change of leaf":                    changeOf("1d", cmpLeaf(Tokens, GtEq, "7")),
	"change of AND":                     changeOf("1w", logic(And, cmpLeaf(Tokens, GtEq, "7"), cmpLeaf(Buffer, Gt, "0"))),
	"change over 1m":                    changeOf("1m", cmpLeaf(Tokens, Gt, "3")),
	"nested change over 1m":             logic(And, changeOf("1m", logic(And, cmpLeaf(Tokens, Gt, "3")))),
	"trigger_time":                      {Operator: GtEq, Metric: TriggerTime, Amount: new(triggerAt.Format(time.RFC3339))},
	"trigger_time inside OR":            logic(Or, Trigger{Operator: GtEq, Metric: TriggerTime, Amount: new(triggerAt.Format(time.RFC3339))}),
	"event_started":                     {Operator: EventStarted, Kind: FreeleechEvent},
	"event_ended personal":              {Operator: EventEnded, Kind: PersonalFreeleechEvent},
	"event_active":                      {Operator: EventActive, Kind: FreeleechEvent},
	"event_started any":                 {Operator: EventStarted, Kind: AnyEventKind},
	"event_ended any":                   {Operator: EventEnded, Kind: AnyEventKind},
	"event_active any":                  {Operator: EventActive, Kind: AnyEventKind},
	"has_freeleech":                     {Operator: HasFreeleech},
	"event_started AND leaf":            logic(And, Trigger{Operator: EventStarted, Kind: FreeleechEvent}, cmpLeaf(Buffer, Lt, "53687091200")),
	"started OR ended":                  logic(Or, Trigger{Operator: EventStarted, Kind: FreeleechEvent}, Trigger{Operator: EventEnded, Kind: FreeleechEvent}),
	"NOT has_freeleech":                 logic(Not, Trigger{Operator: HasFreeleech}),
	"NOT event_active":                  logic(Not, Trigger{Operator: EventActive, Kind: PersonalFreeleechEvent}),
	"event_ended AND NOT has_freeleech": logic(And, Trigger{Operator: EventEnded, Kind: FreeleechEvent}, logic(Not, Trigger{Operator: HasFreeleech})),
	"change beside has_freeleech":       logic(And, Trigger{Operator: HasFreeleech}, changeOf("1d", cmpLeaf(Tokens, GtEq, "7"))),
	"trigger_time AND event_started":    logic(And, Trigger{Operator: GtEq, Metric: TriggerTime, Amount: new(triggerAt.Format(time.RFC3339))}, Trigger{Operator: EventStarted, Kind: FreeleechEvent}),
}

func TestToNodeAcceptsValidTriggers(t *testing.T) {
	for name, trigger := range validTriggers {
		t.Run(name, func(t *testing.T) {
			if _, err := trigger.ToNode(); err != nil {
				t.Errorf("ToNode = %v, want a node", err)
			}
		})
	}
}

// Anything the evaluator couldn't run is rejected when parsed, as a bad request.
func TestToNodeRejectsInvalidTriggers(t *testing.T) {
	future := triggerAt.Format(time.RFC3339)
	cases := map[string]Trigger{
		"empty trigger":               {},
		"unknown operator":            cmpLeaf(Ratio, "~=", "1"),
		"comparison without metric":   {Operator: Lt, Amount: new("1")},
		"unknown metric":              cmpLeaf("karma", Lt, "1"),
		"comparison without amount":   {Operator: Lt, Metric: Ratio},
		"non-numeric amount":          cmpLeaf(Ratio, Lt, "lots"),
		"comparison with children":    {Operator: Lt, Metric: Ratio, Amount: new("1"), Triggers: Triggers{cmpLeaf(Ratio, Lt, "1")}},
		"NOT without child":           logic(Not),
		"NOT with two children":       logic(Not, cmpLeaf(Ratio, Lt, "1"), cmpLeaf(Ratio, Lt, "2")),
		"TRUE with children":          logic(True, cmpLeaf(Ratio, Lt, "1")),
		"AND with metric":             {Operator: And, Metric: Ratio, Amount: new("1")},
		"invalid child inside AND":    logic(And, cmpLeaf(Ratio, Lt, "1"), cmpLeaf(Ratio, Lt, "lots")),
		"invalid child deep in tree":  logic(Or, logic(Not, logic(And, cmpLeaf("karma", Lt, "1")))),
		"change without child":        changeOf("1d"),
		"change with two children":    changeOf("1d", cmpLeaf(Ratio, Lt, "1"), cmpLeaf(Ratio, Lt, "2")),
		"change with bad duration":    changeOf("soon", cmpLeaf(Ratio, Lt, "1")),
		"change with empty amount":    changeOf("", cmpLeaf(Ratio, Lt, "1")),
		"change with blank amount":    changeOf("   ", cmpLeaf(Ratio, Lt, "1")),
		"nested change, empty amount": logic(And, changeOf("", logic(And, cmpLeaf(Tokens, Gt, "3")))),
		"change without amount":       {Operator: Change, Triggers: Triggers{cmpLeaf(Ratio, Lt, "1")}},
		"change of trigger_time":      changeOf("1d", Trigger{Operator: GtEq, Metric: TriggerTime, Amount: &future}),
		"trigger_time with bad date":  cmpLeaf(TriggerTime, GtEq, "tomorrow"),
		"trigger_time without amount": {Operator: GtEq, Metric: TriggerTime},
		"trigger_time with logic op":  {Operator: And, Metric: TriggerTime, Amount: &future},

		"event_started without kind":       {Operator: EventStarted},
		"event_ended without kind":         {Operator: EventEnded},
		"event_active without kind":        {Operator: EventActive},
		"event_started with unknown kind":  {Operator: EventStarted, Kind: "double_upload"},
		"event_active with unknown kind":   {Operator: EventActive, Kind: "silver"},
		"event_started with metric":        {Operator: EventStarted, Kind: FreeleechEvent, Metric: Ratio},
		"event_started with amount":        {Operator: EventStarted, Kind: FreeleechEvent, Amount: new("1")},
		"event_ended with children":        {Operator: EventEnded, Kind: FreeleechEvent, Triggers: Triggers{cmpLeaf(Ratio, Lt, "1")}},
		"event_active with metric":         {Operator: EventActive, Kind: FreeleechEvent, Metric: Ratio},
		"event_active with amount":         {Operator: EventActive, Kind: FreeleechEvent, Amount: new("1")},
		"event_active with children":       {Operator: EventActive, Kind: FreeleechEvent, Triggers: Triggers{{Operator: True}}},
		"has_freeleech with kind":          {Operator: HasFreeleech, Kind: FreeleechEvent},
		"has_freeleech with kind any":      {Operator: HasFreeleech, Kind: AnyEventKind},
		"kind any on a comparison":         {Operator: Lt, Metric: Ratio, Amount: new("1"), Kind: AnyEventKind},
		"event_started with blank kind":    {Operator: EventStarted, Kind: " "},
		"event_started with ANY":           {Operator: EventStarted, Kind: "ANY"},
		"has_freeleech with metric":        {Operator: HasFreeleech, Metric: Ratio},
		"has_freeleech with amount":        {Operator: HasFreeleech, Amount: new("1")},
		"has_freeleech with children":      {Operator: HasFreeleech, Triggers: Triggers{{Operator: True}}},
		"kind on a comparison":             {Operator: Lt, Metric: Ratio, Amount: new("1"), Kind: FreeleechEvent},
		"kind on AND":                      {Operator: And, Kind: FreeleechEvent},
		"kind on TRUE":                     {Operator: True, Kind: FreeleechEvent},
		"kind on NOT":                      {Operator: Not, Kind: FreeleechEvent, Triggers: Triggers{{Operator: HasFreeleech}}},
		"kind on change":                   {Operator: Change, Amount: new("1d"), Kind: FreeleechEvent, Triggers: Triggers{cmpLeaf(Ratio, Lt, "1")}},
		"kind on trigger_time":             {Operator: GtEq, Metric: TriggerTime, Amount: &future, Kind: FreeleechEvent},
		"kind on a child":                  logic(And, cmpLeaf(Ratio, Lt, "1"), Trigger{Operator: True, Kind: FreeleechEvent}),
		"NOT of event_started":             logic(Not, Trigger{Operator: EventStarted, Kind: FreeleechEvent}),
		"NOT of event_ended":               logic(Not, Trigger{Operator: EventEnded, Kind: FreeleechEvent}),
		"NOT of event_started deep":        logic(Not, logic(Or, cmpLeaf(Ratio, Lt, "1"), logic(And, Trigger{Operator: EventStarted, Kind: FreeleechEvent}))),
		"NOT inside NOT of event_ended":    logic(Not, logic(Not, Trigger{Operator: EventEnded, Kind: FreeleechEvent})),
		"change of event_started":          changeOf("1d", Trigger{Operator: EventStarted, Kind: FreeleechEvent}),
		"change of event_active":           changeOf("1d", Trigger{Operator: EventActive, Kind: FreeleechEvent}),
		"change of has_freeleech":          changeOf("1d", Trigger{Operator: HasFreeleech}),
		"change of AND with has_freeleech": changeOf("1d", logic(And, cmpLeaf(Tokens, Gt, "3"), Trigger{Operator: HasFreeleech})),
		"change of NOT event_active":       changeOf("1d", logic(Not, Trigger{Operator: EventActive, Kind: FreeleechEvent})),
	}
	for name, trigger := range cases {
		t.Run(name, func(t *testing.T) {
			node, err := trigger.ToNode()
			if err == nil {
				t.Errorf("ToNode = %T, want an error", node)
			} else if !errors.Is(err, ErrBadRequest) {
				t.Errorf("ToNode error = %v, want one wrapping ErrBadRequest", err)
			}
		})
	}
}

// inSubprocess runs fn in a fresh copy of the test binary, so a stack overflow (which can't
// be recovered) fails this test instead of killing the whole package.
func inSubprocess(t *testing.T, fn func()) {
	t.Helper()
	if os.Getenv("TRIGGER_TREE_SUBPROCESS") == t.Name() {
		fn()
		return
	}
	cmd := exec.Command(os.Args[0], "-test.run=^"+t.Name()+"$", "-test.v")
	cmd.Env = append(os.Environ(), "TRIGGER_TREE_SUBPROCESS="+t.Name())
	out, err := cmd.CombinedOutput()
	if err != nil {
		if len(out) > 2000 {
			out = out[:2000]
		}
		t.Fatalf("subprocess failed: %v\n%s", err, out)
	}
}

// Parsing and printing a trigger gives back the same trigger, so GET returns what was
// posted and what's stored reads back.
func TestTriggerRoundTrip(t *testing.T) {
	inSubprocess(t, func() {
		for name, trigger := range validTriggers {
			node, err := trigger.ToNode()
			if err != nil {
				t.Errorf("%s: ToNode: %v", name, err)
				continue
			}
			back := node.ToTrigger()
			again, err := back.ToNode()
			if err != nil {
				t.Errorf("%s: printed trigger %+v doesn't parse again: %v", name, back, err)
				continue
			}
			if !reflect.DeepEqual(again.ToTrigger(), back) {
				t.Errorf("%s: second round trip = %+v, want %+v", name, again.ToTrigger(), back)
			}
			if trigger.Operator == Change {
				// the duration may come back in another format; everything else is exact
				if len(back.Triggers) != 1 || !reflect.DeepEqual(back.Triggers, trigger.Triggers) {
					t.Errorf("%s: change printed with children %+v, want %+v", name, back.Triggers, trigger.Triggers)
				}
				continue
			}
			if !reflect.DeepEqual(back, trigger) && !(name == "empty AND" || name == "empty OR") {
				t.Errorf("%s: ToTrigger = %+v, want %+v", name, back, trigger)
			}
		}
	})
}

// fakeData serves backfilled points: the latest point at or before the asked time.
type fakeData struct {
	points []DataPoint // oldest first
	asked  []time.Time
}

func (f *fakeData) get(t time.Time) (DataPoint, error) {
	f.asked = append(f.asked, t)
	for i := len(f.points) - 1; i >= 0; i-- {
		if !f.points[i].Timestamp.After(t) {
			return f.points[i], nil
		}
	}
	return DataPoint{}, ErrNotFound
}

var checkTime = time.Date(2026, 6, 1, 12, 0, 0, 0, time.UTC)

// checkPoint: ratio 3, buffer 2000, bonus 50.5, tokens 7.
func checkPoint() DataPoint {
	return DataPoint{TrackerSlug: "t1", Timestamp: checkTime, DataSource: APISource, Upload: new(int64(3000)), Download: new(int64(1000)), BonusPoints: new(50.5), Tokens: new(7)}
}

// check evaluates trigger against dp at a buffer ratio of 1.0, so buffer is upload - download.
func check(t *testing.T, trigger Trigger, dp DataPoint, data *fakeData) (bool, error) {
	t.Helper()
	return checkAt(t, trigger, dp, data, 1)
}

// checkAt evaluates trigger against dp with the tracker's buffer ratio.
func checkAt(t *testing.T, trigger Trigger, dp DataPoint, data *fakeData, bufferRatio float64) (bool, error) {
	t.Helper()
	node, err := trigger.ToNode()
	if err != nil {
		js, _ := json.Marshal(trigger)
		t.Fatalf("ToNode(%s): %v", js, err)
	}
	if data == nil {
		data = &fakeData{}
	}
	return node.Check(NewEnv(dp, bufferRatio, dp.Timestamp, data.get))
}

// "metric op amount" holds exactly when the point's value compares that way to the amount.
func TestCheckComparisons(t *testing.T) {
	cases := []struct {
		trigger Trigger
		want    bool
	}{
		{cmpLeaf(Ratio, Lt, "3.5"), true},
		{cmpLeaf(Ratio, Lt, "2.5"), false},
		{cmpLeaf(Ratio, Eq, "3"), true},
		{cmpLeaf(Ratio, Gt, "2.5"), true},
		{cmpLeaf(Ratio, Gt, "3"), false},
		{cmpLeaf(Buffer, GtEq, "2000"), true},
		{cmpLeaf(Buffer, Gt, "2000"), false},
		{cmpLeaf(Buffer, Lt, "2001"), true},
		{cmpLeaf(BonusPoints, LtEq, "50.5"), true},
		{cmpLeaf(BonusPoints, NotEq, "50.5"), false},
		{cmpLeaf(BonusPoints, Gt, "50"), true},
		{cmpLeaf(Tokens, Eq, "7"), true},
		{cmpLeaf(Tokens, Lt, "7"), false},
		{cmpLeaf(Tokens, Gt, "6"), true},
		{cmpLeaf(Tokens, NotEq, "8"), true},
	}
	for _, c := range cases {
		name := string(c.trigger.Metric) + " " + string(c.trigger.Operator) + " " + *c.trigger.Amount
		t.Run(name, func(t *testing.T) {
			got, err := check(t, c.trigger, checkPoint(), nil)
			if err != nil || got != c.want {
				t.Errorf("Check = %v, %v; want %v (point: ratio 3, buffer 2000, bonus 50.5, tokens 7)", got, err, c.want)
			}
		})
	}
}

func TestCheckZeroDownloadRatioIsZero(t *testing.T) {
	dp := DataPoint{Timestamp: checkTime, Upload: new(int64(500)), Download: new(int64(0))}
	for _, c := range []struct {
		trigger Trigger
		want    bool
	}{
		{cmpLeaf(Ratio, Lt, "1"), true},
		{cmpLeaf(Ratio, Eq, "0"), true},
		{cmpLeaf(Ratio, Gt, "0"), false},
	} {
		if got, err := check(t, c.trigger, dp, nil); err != nil || got != c.want {
			t.Errorf("ratio %s %s with download 0: Check = %v, %v; want %v", c.trigger.Operator, *c.trigger.Amount, got, err, c.want)
		}
	}
}

// A metric the point doesn't have can't be checked: an error, never true.
func TestCheckMissingField(t *testing.T) {
	dp := DataPoint{Timestamp: checkTime, Upload: new(int64(500))}
	for _, trigger := range []Trigger{
		cmpLeaf(Ratio, Gt, "0"),
		cmpLeaf(Buffer, Gt, "-1"),
		cmpLeaf(BonusPoints, Gt, "-1"),
		cmpLeaf(Tokens, Gt, "-1"),
		logic(Not, cmpLeaf(Tokens, Gt, "-1")),
	} {
		got, err := check(t, trigger, dp, nil)
		if got || err == nil {
			t.Errorf("%+v on a point without the field: Check = %v, %v; want false with an error", trigger, got, err)
		}
	}
}

func TestCheckLogic(t *testing.T) {
	yes := cmpLeaf(Tokens, Gt, "0")
	no := cmpLeaf(Tokens, Gt, "100")
	cases := []struct {
		name    string
		trigger Trigger
		want    bool
	}{
		{"AND all true", logic(And, yes, yes), true},
		{"AND one false", logic(And, yes, no), false},
		{"OR one true", logic(Or, no, yes), true},
		{"OR all false", logic(Or, no, no), false},
		{"NOT false", logic(Not, no), true},
		{"NOT true", logic(Not, yes), false},
		{"nested", logic(And, logic(Or, no, yes), logic(Not, no)), true},
		{"empty AND", logic(And), true},
		{"empty OR", logic(Or), true},
		{"TRUE", Trigger{Operator: True}, true},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			if got, err := check(t, c.trigger, checkPoint(), nil); err != nil || got != c.want {
				t.Errorf("Check = %v, %v; want %v", got, err, c.want)
			}
		})
	}
}

// change compares the point with the backfilled state at least amount before the point:
// every metric under it is "new minus old", worked out per metric.
func TestCheckChange(t *testing.T) {
	data := func() *fakeData {
		return &fakeData{points: []DataPoint{
			// two days before: ratio 2, buffer 1000, tokens 5
			{Timestamp: checkTime.Add(-48 * time.Hour), Upload: new(int64(2000)), Download: new(int64(1000)), Tokens: new(5), BonusPoints: new(10.5)},
			// twelve hours before: too recent for a 1d change
			{Timestamp: checkTime.Add(-12 * time.Hour), Upload: new(int64(2900)), Download: new(int64(1000)), Tokens: new(11), BonusPoints: new(50.0)},
		}}
	}
	cases := []struct {
		name    string
		trigger Trigger
		want    bool
	}{
		{"tokens up by 2 (7 - 5)", changeOf("1d", cmpLeaf(Tokens, Eq, "2")), true},
		{"tokens not up by 6 (11 was too recent)", changeOf("1d", cmpLeaf(Tokens, Eq, "6")), false},
		{"ratio up by 1 (3 - 2), not ratio of the differences", changeOf("1d", cmpLeaf(Ratio, Eq, "1")), true},
		{"buffer up by 1000", changeOf("1d", cmpLeaf(Buffer, Eq, "1000")), true},
		{"bonus up by 40", changeOf("1d", cmpLeaf(BonusPoints, Eq, "40")), true},
		{"whole subtree sees the change", changeOf("1d", logic(And, cmpLeaf(Tokens, Eq, "2"), logic(Not, cmpLeaf(Buffer, Lt, "0")))), true},
		{"change next to a plain comparison", logic(And, changeOf("1d", cmpLeaf(Tokens, Eq, "2")), cmpLeaf(Tokens, Eq, "7")), true},
		{"tokens went down is negative", changeOf("1d", cmpLeaf(Tokens, Lt, "0")), false},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			d := data()
			if got, err := check(t, c.trigger, checkPoint(), d); err != nil || got != c.want {
				t.Errorf("Check = %v, %v; want %v", got, err, c.want)
			}
			if len(d.asked) == 0 || !d.asked[0].Equal(checkTime.Add(-24*time.Hour)) {
				t.Errorf("old data asked for at %v, want one day before the point (%v)", d.asked, checkTime.Add(-24*time.Hour))
			}
		})
	}

	t.Run("nothing old enough never fires", func(t *testing.T) {
		got, _ := check(t, changeOf("3d", cmpLeaf(Tokens, GtEq, "0")), checkPoint(), data())
		if got {
			t.Errorf("Check = true with no point 3 days back, want false")
		}
	})
}

// trigger_time compares the evaluation time with the amount: ">= T" holds from T onwards.
func TestCheckTriggerTime(t *testing.T) {
	at := triggerAt.Format(time.RFC3339)
	cases := []struct {
		name string
		op   Operator
		now  time.Time
		want bool
	}{
		{">= before the time", GtEq, triggerAt.Add(-time.Minute), false},
		{">= at the time", GtEq, triggerAt, true},
		{">= after the time", GtEq, triggerAt.Add(time.Hour), true},
		{"< before the time", Lt, triggerAt.Add(-time.Minute), true},
		{"< after the time", Lt, triggerAt.Add(time.Minute), false},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			node, err := cmpLeaf(TriggerTime, c.op, at).ToNode()
			if err != nil {
				t.Fatalf("ToNode: %v", err)
			}
			got, err := node.Check(NewEnv(DataPoint{TrackerSlug: "t1"}, 1, c.now, (&fakeData{}).get))
			if err != nil || got != c.want {
				t.Errorf("Check at %v = %v, %v; want %v", c.now, got, err, c.want)
			}
		})
	}
}

// B50: a branch that can't be checked (its field is missing) doesn't stop the other
// branches being checked; it just can't make the trigger true on its own.
func TestCheckLogicWithUncheckableBranch(t *testing.T) {
	dp := DataPoint{Timestamp: checkTime, Tokens: new(7)} // no upload/download: ratio can't be checked
	missing := cmpLeaf(Ratio, Gt, "0")
	yes := cmpLeaf(Tokens, Gt, "0")
	no := cmpLeaf(Tokens, Gt, "100")
	cases := []struct {
		name    string
		trigger Trigger
		want    bool
	}{
		{"OR with a true branch", logic(Or, missing, yes), true},
		{"OR with the true branch first", logic(Or, yes, missing), true},
		{"OR nested in AND", logic(And, logic(Or, missing, yes), yes), true},
		{"OR with only false branches", logic(Or, missing, no), false},
		{"AND with a false branch", logic(And, missing, no), false},
		{"AND with only true branches", logic(And, missing, yes), false},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			got, err := check(t, c.trigger, dp, nil)
			if got != c.want {
				t.Errorf("B50: Check = %v, %v; want %v", got, err, c.want)
			}
		})
	}
}

// A change amount prints back exactly as given, so GET shows the duration the user picked.
func TestChangeAmountRoundTripsExactly(t *testing.T) {
	for _, amount := range []string{"1m", "10s", "12h", "1d", "1w", "30d", "1h30m"} {
		t.Run(amount, func(t *testing.T) {
			node, err := changeOf(amount, cmpLeaf(Tokens, Gt, "3")).ToNode()
			if err != nil {
				t.Fatalf("ToNode: %v", err)
			}
			if back := node.ToTrigger(); back.Amount == nil || *back.Amount != amount {
				t.Errorf("ToTrigger amount = %v, want %q", back.Amount, amount)
			}
		})
	}
}

// storedChangeTrigger is how a real "tokens went up by more than 3 since the last sync"
// automation is stored: AND > change > AND > leaf.
func storedChangeTrigger(amount string) string {
	return `{"operator":"AND","triggers":[{"operator":"change","triggers":[{"operator":"AND","triggers":[{"operator":"\u003e","metric":"tokens","amount":"3"}]}],"amount":"` + amount + `"}]}`
}

// A stored change trigger with a duration loads and stores back the same.
func TestStoredChangeTriggerLoads(t *testing.T) {
	stored := storedChangeTrigger("1m")
	var trigger Trigger
	if err := trigger.Scan(stored); err != nil {
		t.Fatalf("Scan: %v", err)
	}
	node, err := trigger.ToNode()
	if err != nil {
		t.Fatalf("ToNode: %v", err)
	}
	back, err := node.ToTrigger().Value()
	if err != nil {
		t.Fatalf("Value: %v", err)
	}
	if !jsonSame(t, back.(string), stored) {
		t.Errorf("stored back as %s, want %s", back, stored)
	}
}

// A stored change trigger with an empty amount is malformed: it reads, but doesn't parse.
func TestStoredChangeTriggerWithEmptyAmountIsRejected(t *testing.T) {
	var trigger Trigger
	if err := trigger.Scan(storedChangeTrigger("")); err != nil {
		t.Fatalf("Scan: %v", err)
	}
	if node, err := trigger.ToNode(); err == nil {
		t.Errorf("ToNode = %T, want an error", node)
	} else if !errors.Is(err, ErrBadRequest) {
		t.Errorf("ToNode error = %v, want one wrapping ErrBadRequest", err)
	}
}

func jsonSame(t *testing.T, a, b string) bool {
	t.Helper()
	var x, y any
	if err := json.Unmarshal([]byte(a), &x); err != nil {
		t.Fatalf("unmarshal %s: %v", a, err)
	}
	if err := json.Unmarshal([]byte(b), &y); err != nil {
		t.Fatalf("unmarshal %s: %v", b, err)
	}
	return reflect.DeepEqual(x, y)
}

// A 1m change ("previous sync") compares the point with the latest point at least a minute
// older: the previous hourly sync, not the point itself (which ingestion has already stored)
// and not a near-duplicate from another source a few seconds earlier.
func TestCheckChangeOverOneMinute(t *testing.T) {
	older := DataPoint{Timestamp: checkTime.Add(-48 * time.Hour), Upload: new(int64(2000)), Download: new(int64(1000)), Tokens: new(5), BonusPoints: new(10.5)}
	previous := DataPoint{Timestamp: checkTime.Add(-time.Hour), Upload: new(int64(2900)), Download: new(int64(1000)), Tokens: new(11), BonusPoints: new(50.0)}
	nearDuplicate := DataPoint{Timestamp: checkTime.Add(-3 * time.Second), DataSource: UserscriptSource, Upload: new(int64(3000)), Download: new(int64(1000)), Tokens: new(7), BonusPoints: new(50.5)}
	setups := map[string]func() *fakeData{
		"point stored":         func() *fakeData { return &fakeData{points: []DataPoint{older, previous, checkPoint()}} },
		"point not stored":     func() *fakeData { return &fakeData{points: []DataPoint{older, previous}} },
		"near-duplicate first": func() *fakeData { return &fakeData{points: []DataPoint{older, previous, nearDuplicate, checkPoint()}} },
	}

	cases := []struct {
		name    string
		trigger Trigger
		want    bool
	}{
		{"tokens down by 4 (7 - 11)", changeOf("1m", cmpLeaf(Tokens, Eq, "-4")), true},
		{"not compared with itself or the near-duplicate", changeOf("1m", cmpLeaf(Tokens, Eq, "0")), false},
		{"not compared with the older point", changeOf("1m", cmpLeaf(Tokens, Eq, "2")), false},
		{"buffer up by 100 (2000 - 1900)", changeOf("1m", cmpLeaf(Buffer, Eq, "100")), true},
		{"bonus up by 0.5", changeOf("1m", cmpLeaf(BonusPoints, Eq, "0.5")), true},
		{"whole subtree sees the change", changeOf("1m", logic(And, cmpLeaf(Tokens, Lt, "0"), cmpLeaf(Buffer, Gt, "0"))), true},
		{"next to a plain comparison", logic(And, changeOf("1m", cmpLeaf(Tokens, Eq, "-4")), cmpLeaf(Tokens, Eq, "7")), true},
		{"next to a 1d change", logic(And, changeOf("1m", cmpLeaf(Tokens, Eq, "-4")), changeOf("1d", cmpLeaf(Tokens, Eq, "2"))), true},
	}
	for _, c := range cases {
		for setup, data := range setups {
			t.Run(c.name+"/"+setup, func(t *testing.T) {
				d := data()
				if got, err := check(t, c.trigger, checkPoint(), d); err != nil || got != c.want {
					t.Errorf("Check = %v, %v; want %v (previous sync: tokens 11, buffer 1900, bonus 50)", got, err, c.want)
				}
				if len(d.asked) == 0 || !d.asked[0].Equal(checkTime.Add(-time.Minute)) {
					t.Errorf("old data asked for at %v, want one minute before the point (%v)", d.asked, checkTime.Add(-time.Minute))
				}
			})
		}
	}

	t.Run("a point exactly a minute old counts", func(t *testing.T) {
		atMinute := DataPoint{Timestamp: checkTime.Add(-time.Minute), Upload: new(int64(3000)), Download: new(int64(1000)), Tokens: new(9), BonusPoints: new(50.5)}
		d := &fakeData{points: []DataPoint{previous, atMinute, checkPoint()}}
		if got, err := check(t, changeOf("1m", cmpLeaf(Tokens, Eq, "-2")), checkPoint(), d); err != nil || !got {
			t.Errorf("Check = %v, %v; want true (7 - 9)", got, err)
		}
	})

	t.Run("first point never fires", func(t *testing.T) {
		for name, d := range map[string]*fakeData{
			"no points":             {},
			"only itself":           {points: []DataPoint{checkPoint()}},
			"only a near-duplicate": {points: []DataPoint{nearDuplicate, checkPoint()}},
		} {
			if got, _ := check(t, changeOf("1m", cmpLeaf(Tokens, GtEq, "0")), checkPoint(), d); got {
				t.Errorf("%s: Check = true with nothing a minute old, want false", name)
			}
		}
	})
}

// Buffer is upload / buffer ratio - download, the tracker's own figure.
func TestCheckBufferAtBufferRatio(t *testing.T) {
	// checkPoint at 0.4: 3000 / 0.4 - 1000 = 6500.
	cases := []struct {
		trigger Trigger
		want    bool
	}{
		{cmpLeaf(Buffer, Eq, "6500"), true},
		{cmpLeaf(Buffer, Gt, "6499"), true},
		{cmpLeaf(Buffer, Lt, "6500"), false},
		// Not upload - download.
		{cmpLeaf(Buffer, Eq, "2000"), false},
	}
	for _, c := range cases {
		name := string(c.trigger.Operator) + " " + *c.trigger.Amount
		t.Run(name, func(t *testing.T) {
			got, err := checkAt(t, c.trigger, checkPoint(), nil, 0.4)
			if err != nil || got != c.want {
				t.Errorf("Check = %v, %v; want %v (point: upload 3000, download 1000, buffer ratio 0.4)", got, err, c.want)
			}
		})
	}
}

// A change in buffer compares both ends at the tracker's buffer ratio.
func TestCheckBufferChangeAtBufferRatio(t *testing.T) {
	// Two days before: 2000 / 0.4 - 1000 = 4000. Now: 6500. Up by 2500.
	data := &fakeData{points: []DataPoint{
		{Timestamp: checkTime.Add(-48 * time.Hour), Upload: new(int64(2000)), Download: new(int64(1000))},
	}}
	got, err := checkAt(t, changeOf("1d", cmpLeaf(Buffer, Eq, "2500")), checkPoint(), data, 0.4)
	if err != nil || !got {
		t.Errorf("Check = %v, %v; want true (buffer 4000 to 6500 at 0.4)", got, err)
	}
}
