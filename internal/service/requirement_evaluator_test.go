package service

import (
	"encoding/json"
	"math"
	"reflect"
	"slices"
	"testing"
	"time"

	"github.com/TrackerSquared/TrackerSquared/internal/domain"
)

// The evaluator answers three things for a set of requirements: is it met, what is still
// left for every requirement that isn't met (nil for met ones, which the web relies on),
// and which requirements couldn't be checked because the data is missing. The progression
// tests in stats_test.go cover it through the service; these call it directly.

// reqPoint: upload 2000, download 1000 (ratio 2), seedsize 5000, 4 uploads, bonus 50.5,
// average seedtime 3 days, seeding 6 torrents.
func reqPoint() *domain.DataPoint {
	return &domain.DataPoint{
		TrackerSlug: "t1", Timestamp: baseTime, DataSource: domain.APISource,
		Upload: new(int64(2000)), Download: new(int64(1000)), Seedsize: new(int64(5000)),
		Uploads: new(4), BonusPoints: new(50.5), AvgSeedtime: new(int64(3 * 24 * 60 * 60)),
		Seeding: new(6),
	}
}

// joinedDaysAgo is a tracker without groups that joined n days ago.
func joinedDaysAgo(n int) *domain.Tracker {
	joined := time.Now().UTC().Add(-time.Duration(n) * 24 * time.Hour)
	return &domain.Tracker{JoinDate: &joined}
}

// evalReq evaluates req, failing the test on an error, and returns failed_to_check sorted.
func evalReq(t *testing.T, e *RequirementEvaluator, req domain.Requirements) (domain.Requirements, []string, bool) {
	t.Helper()
	progress, err := e.EvaluateRequirement(req)
	if err != nil {
		t.Fatalf("EvaluateRequirement(%+v): %v", req, err)
	}
	failed := slices.Clone(progress.FailedToCheck)
	slices.Sort(failed)
	return progress.Remaining, failed, progress.IsMet
}

func sameFailed(got, want []string) bool {
	return slices.Equal(got, want) || (len(got) == 0 && len(want) == 0)
}

func customNumber(v any) (float64, bool) {
	switch n := v.(type) {
	case int:
		return float64(n), true
	case int64:
		return float64(n), true
	case float64:
		return n, true
	}
	return 0, false
}

func TestRequirementEvaluatorEmptyRequirementsAreMet(t *testing.T) {
	e := NewRequirementEvaluator(joinedDaysAgo(100), reqPoint(), nil, time.Now().UTC())
	progress, failed, met := evalReq(t, e, domain.Requirements{})
	if !met || len(failed) != 0 || !progress.IsZero() {
		t.Errorf("met = %v failed = %v progress = %+v, want met with nothing left or failed", met, failed, progress)
	}
}

// Every built-in requirement is a minimum (max ratio a maximum), reaching it exactly counts,
// and what is left is reported only for the requirements that aren't met.
func TestRequirementEvaluatorBuiltInRequirements(t *testing.T) {
	cases := []struct {
		name string
		req  domain.Requirements
		met  bool
		left domain.Requirements // only the unmet fields are set
	}{
		{"upload over", domain.Requirements{Upload: byteSize(1000)}, true, domain.Requirements{}},
		{"upload exactly", domain.Requirements{Upload: byteSize(2000)}, true, domain.Requirements{}},
		{"upload short", domain.Requirements{Upload: byteSize(2500)}, false, domain.Requirements{Upload: byteSize(500)}},

		{"download over", domain.Requirements{Download: byteSize(10)}, true, domain.Requirements{}},
		{"download exactly", domain.Requirements{Download: byteSize(1000)}, true, domain.Requirements{}},
		{"download short", domain.Requirements{Download: byteSize(1600)}, false, domain.Requirements{Download: byteSize(600)}},

		{"seedsize over", domain.Requirements{Seedsize: byteSize(4999)}, true, domain.Requirements{}},
		{"seedsize exactly", domain.Requirements{Seedsize: byteSize(5000)}, true, domain.Requirements{}},
		{"seedsize short", domain.Requirements{Seedsize: byteSize(8000)}, false, domain.Requirements{Seedsize: byteSize(3000)}},

		{"ratio over", domain.Requirements{Ratio: new(1.5)}, true, domain.Requirements{}},
		{"ratio exactly", domain.Requirements{Ratio: new(2.0)}, true, domain.Requirements{}},
		{"ratio short", domain.Requirements{Ratio: new(2.5)}, false, domain.Requirements{Ratio: new(0.5)}},

		{"max ratio under", domain.Requirements{MaxRatio: new(3.0)}, true, domain.Requirements{}},
		{"max ratio exactly", domain.Requirements{MaxRatio: new(2.0)}, true, domain.Requirements{}},
		{"max ratio over", domain.Requirements{MaxRatio: new(1.5)}, false, domain.Requirements{MaxRatio: new(-0.5)}},

		{"seedtime over", domain.Requirements{AvgSeedtime: days(2)}, true, domain.Requirements{}},
		{"seedtime exactly", domain.Requirements{AvgSeedtime: days(3)}, true, domain.Requirements{}},
		{"seedtime short", domain.Requirements{AvgSeedtime: days(7)}, false, domain.Requirements{AvgSeedtime: days(4)}},

		{"uploads over", domain.Requirements{Uploads: new(1)}, true, domain.Requirements{}},
		{"uploads exactly", domain.Requirements{Uploads: new(4)}, true, domain.Requirements{}},
		{"uploads short", domain.Requirements{Uploads: new(10)}, false, domain.Requirements{Uploads: new(6)}},

		{"bonus over", domain.Requirements{BonusPoints: new(10.0)}, true, domain.Requirements{}},
		{"bonus exactly", domain.Requirements{BonusPoints: new(50.5)}, true, domain.Requirements{}},
		{"bonus short", domain.Requirements{BonusPoints: new(60.0)}, false, domain.Requirements{BonusPoints: new(9.5)}},

		{"seeding over", domain.Requirements{Seeding: new(2)}, true, domain.Requirements{}},
		{"seeding exactly", domain.Requirements{Seeding: new(6)}, true, domain.Requirements{}},
		{"seeding short", domain.Requirements{Seeding: new(10)}, false, domain.Requirements{Seeding: new(4)}},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			e := NewRequirementEvaluator(joinedDaysAgo(100), reqPoint(), nil, time.Now().UTC())
			progress, failed, met := evalReq(t, e, c.req)
			if met != c.met {
				t.Errorf("met = %v, want %v", met, c.met)
			}
			if len(failed) != 0 {
				t.Errorf("failed_to_check = %v, want none (the data is there)", failed)
			}
			assertProgress(t, progress, c.left)
		})
	}
}

// assertProgress compares the built-in fields of a progression, nil meaning met.
func assertProgress(t *testing.T, got, want domain.Requirements) {
	t.Helper()
	got.Custom, got.AnyOf, got.AllOf = nil, nil, nil
	if !reflect.DeepEqual(got, want) {
		g, _ := json.Marshal(got)
		w, _ := json.Marshal(want)
		t.Errorf("progress = %s, want %s", g, w)
	}
}

// A requirement whose data is missing can't be checked: it is reported under its JSON name
// and the requirements are not met.
func TestRequirementEvaluatorMissingDataCannotBeChecked(t *testing.T) {
	empty := &domain.DataPoint{TrackerSlug: "t1", Timestamp: baseTime, DataSource: domain.APISource}
	uploadOnly := &domain.DataPoint{TrackerSlug: "t1", Timestamp: baseTime, DataSource: domain.APISource, Upload: new(int64(2000))}
	cases := []struct {
		name    string
		tracker *domain.Tracker
		point   *domain.DataPoint
		req     domain.Requirements
		want    string
	}{
		{"upload", joinedDaysAgo(100), empty, domain.Requirements{Upload: byteSize(1)}, "upload"},
		{"download", joinedDaysAgo(100), empty, domain.Requirements{Download: byteSize(1)}, "download"},
		{"seedsize", joinedDaysAgo(100), empty, domain.Requirements{Seedsize: byteSize(1)}, "seedsize"},
		{"ratio without download", joinedDaysAgo(100), uploadOnly, domain.Requirements{Ratio: new(0.1)}, "ratio"},
		{"max ratio without download", joinedDaysAgo(100), uploadOnly, domain.Requirements{MaxRatio: new(10.0)}, "max_ratio"},
		{"seedtime", joinedDaysAgo(100), empty, domain.Requirements{AvgSeedtime: days(1)}, "average_seedtime"},
		{"uploads", joinedDaysAgo(100), empty, domain.Requirements{Uploads: new(1)}, "uploads"},
		{"bonus", joinedDaysAgo(100), empty, domain.Requirements{BonusPoints: new(1.0)}, "bonus_points"},
		{"seeding", joinedDaysAgo(100), empty, domain.Requirements{Seeding: new(1)}, "seeding"},
		{"no join date", &domain.Tracker{}, reqPoint(), domain.Requirements{AccountAge: days(1)}, "account_age"},
		{"zero join date", &domain.Tracker{JoinDate: &time.Time{}}, reqPoint(), domain.Requirements{AccountAge: days(1)}, "account_age"},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			e := NewRequirementEvaluator(c.tracker, c.point, nil, time.Now().UTC())
			_, failed, met := evalReq(t, e, c.req)
			if met || !sameFailed(failed, []string{c.want}) {
				t.Errorf("met = %v failed = %v, want unmet with only %s not checkable", met, failed, c.want)
			}
		})
	}
}

// With nothing known about the tracker (no tracker, data point or custom metrics), every
// requirement is uncheckable rather than a panic or an error.
func TestRequirementEvaluatorNilInputs(t *testing.T) {
	e := NewRequirementEvaluator(nil, nil, nil, time.Now().UTC())
	req := domain.Requirements{
		Upload: byteSize(1), Download: byteSize(1), Seedsize: byteSize(1), Ratio: new(1.0), MaxRatio: new(1.0),
		AccountAge: days(1), AvgSeedtime: days(1), Uploads: new(1), BonusPoints: new(1.0),
		Custom: map[string]any{"adoptions": 1},
	}
	progress, failed, met := evalReq(t, e, req)
	want := []string{"account_age", "average_seedtime", "bonus_points", "custom.adoptions", "download", "max_ratio", "ratio", "seedsize", "upload", "uploads"}
	if met || !slices.Equal(failed, want) {
		t.Errorf("met = %v failed = %v, want unmet with failed %v", met, failed, want)
	}
	assertProgress(t, progress, domain.Requirements{})
}

// Account age is measured from the join date to now.
func TestRequirementEvaluatorAccountAge(t *testing.T) {
	e := NewRequirementEvaluator(joinedDaysAgo(100), reqPoint(), nil, time.Now().UTC())

	for _, d := range []int{30, 99} {
		progress, failed, met := evalReq(t, e, domain.Requirements{AccountAge: days(d)})
		if !met || len(failed) != 0 || progress.AccountAge != nil {
			t.Errorf("%d days after 100: met = %v failed = %v left = %v, want met", d, met, failed, progress.AccountAge)
		}
	}

	progress, failed, met := evalReq(t, e, domain.Requirements{AccountAge: days(365)})
	if met || len(failed) != 0 {
		t.Errorf("365 days after 100: met = %v failed = %v, want unmet and checkable", met, failed)
	}
	want := *days(265)
	if progress.AccountAge == nil || math.Abs(float64(*progress.AccountAge-want)) > 5 {
		t.Errorf("account age left = %v, want about %v seconds (265 days)", progress.AccountAge, want)
	}
}

// With nothing downloaded the tracker's ratio is infinite, not unknown: a minimum ratio is
// met and a maximum ratio is exceeded.
func TestRequirementEvaluatorZeroDownloadRatio(t *testing.T) {
	dp := &domain.DataPoint{TrackerSlug: "t1", Timestamp: baseTime, DataSource: domain.APISource, Upload: new(int64(500)), Download: new(int64(0))}
	e := NewRequirementEvaluator(joinedDaysAgo(100), dp, nil, time.Now().UTC())

	_, failed, met := evalReq(t, e, domain.Requirements{Ratio: new(1.0)})
	if !met || len(failed) != 0 {
		t.Errorf("min ratio with nothing downloaded: met = %v failed = %v, want met", met, failed)
	}
	_, failed, met = evalReq(t, e, domain.Requirements{MaxRatio: new(1.0)})
	if met || len(failed) != 0 {
		t.Errorf("max ratio with nothing downloaded: met = %v failed = %v, want unmet and checkable", met, failed)
	}
}

// All requirements must hold; each unmet one reports what is left, the met ones nothing.
func TestRequirementEvaluatorCombinesRequirements(t *testing.T) {
	dp := reqPoint()
	dp.Seedsize = nil
	e := NewRequirementEvaluator(joinedDaysAgo(100), dp, nil, time.Now().UTC())
	req := domain.Requirements{
		Upload:      byteSize(1000), // met
		Ratio:       new(2.5),       // short by 0.5
		Uploads:     new(10),        // short by 6
		BonusPoints: new(50.0),      // met
		Seedsize:    byteSize(1),    // no data
	}
	progress, failed, met := evalReq(t, e, req)
	if met {
		t.Errorf("met = true, want false")
	}
	if !sameFailed(failed, []string{"seedsize"}) {
		t.Errorf("failed_to_check = %v, want [seedsize]", failed)
	}
	assertProgress(t, progress, domain.Requirements{Ratio: new(0.5), Uploads: new(6)})

	// everything met except the one that can't be checked: still not met
	_, failed, met = evalReq(t, e, domain.Requirements{Upload: byteSize(1000), Seedsize: byteSize(1)})
	if met || !sameFailed(failed, []string{"seedsize"}) {
		t.Errorf("met but uncheckable: met = %v failed = %v, want unmet with [seedsize]", met, failed)
	}
}

// Custom requirements compare numerically with the stored metrics, whichever number types
// the definition (YAML int/float, JSON float) and the metric (int, float, bytes as int64) use.
func TestRequirementEvaluatorCustom(t *testing.T) {
	metrics := map[string]any{"adoptions": 15, "karma": 7.5, "freeleech": int64(2048)}
	cases := []struct {
		name string
		key  string
		want any
		met  bool
		left float64
	}{
		{"int over int", "adoptions", 10, true, 0},
		{"int exactly int", "adoptions", 15, true, 0},
		{"int short of int", "adoptions", 20, false, 5},
		{"json float over int", "adoptions", 10.0, true, 0},
		{"json float short of int", "adoptions", 16.0, false, 1},
		{"int over float", "karma", 7, true, 0},
		{"float exactly float", "karma", 7.5, true, 0},
		{"float short of float", "karma", 10.0, false, 2.5},
		{"int over bytes", "freeleech", 1024, true, 0},
		{"int short of bytes", "freeleech", 4096, false, 2048},
		{"int64 over bytes", "freeleech", int64(2000), true, 0},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			k := c.key
			e := NewRequirementEvaluator(joinedDaysAgo(100), reqPoint(), metrics, time.Now().UTC())
			progress, failed, met := evalReq(t, e, domain.Requirements{Custom: map[string]any{k: c.want}})
			if met != c.met || len(failed) != 0 {
				t.Errorf("met = %v failed = %v, want met %v and nothing failed", met, failed, c.met)
			}
			left, isSet := progress.Custom[k]
			if c.met {
				if isSet {
					t.Errorf("progress.custom[%s] = %v, want unset when met", k, left)
				}
				return
			}
			n, ok := customNumber(left)
			if !ok || n != c.left {
				t.Errorf("progress.custom[%s] = %v (%T), want %v", k, left, left, c.left)
			}
		})
	}
}

// Custom requirements that can't be compared are reported as not checkable: an unknown
// metric, a requirement that isn't a number (the pathways "manual:" entries) and a stored
// value that isn't a number. Other custom requirements are still checked.
func TestRequirementEvaluatorCustomCannotBeChecked(t *testing.T) {
	metrics := map[string]any{"adoptions": 15, "odd": "fifteen"}
	cases := []struct {
		name string
		key  string
		want any
	}{
		{"unknown metric", "nope", 1},
		{"manual requirement", "manual:Be active on the forums", true},
		{"text requirement", "adoptions", "lots"},
		{"metric not a number", "odd", 1},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			e := NewRequirementEvaluator(joinedDaysAgo(100), reqPoint(), metrics, time.Now().UTC())
			progress, err := e.EvaluateRequirement(domain.Requirements{Custom: map[string]any{c.key: c.want}})
			if err != nil {
				t.Fatalf("EvaluateRequirement: %v, want the requirement reported as not checkable", err)
			}
			if progress.IsMet || !sameFailed(progress.FailedToCheck, []string{"custom." + c.key}) {
				t.Errorf("met = %v failed = %v, want unmet with [custom.%s]", progress.IsMet, progress.FailedToCheck, c.key)
			}
		})
	}

	e := NewRequirementEvaluator(joinedDaysAgo(100), reqPoint(), metrics, time.Now().UTC())
	progress, failed, met := evalReq(t, e, domain.Requirements{Custom: map[string]any{"nope": 1, "adoptions": 20}})
	if met || !sameFailed(failed, []string{"custom.nope"}) {
		t.Errorf("mixed: met = %v failed = %v, want unmet with [custom.nope]", met, failed)
	}
	if n, ok := customNumber(progress.Custom["adoptions"]); !ok || n != 5 {
		t.Errorf("mixed: progress.custom[adoptions] = %v, want 5", progress.Custom["adoptions"])
	}
}

// any_of is met when one branch is; its progression has one entry per branch, in order.
func TestRequirementEvaluatorAnyOf(t *testing.T) {
	e := NewRequirementEvaluator(joinedDaysAgo(100), reqPoint(), nil, time.Now().UTC())

	progress, failed, met := evalReq(t, e, domain.Requirements{AnyOf: []domain.Requirements{
		{Upload: byteSize(5000)},
		{BonusPoints: new(100.0)},
	}})
	if met || len(failed) != 0 {
		t.Errorf("no branch met: met = %v failed = %v, want unmet and checkable", met, failed)
	}
	if len(progress.AnyOf) != 2 {
		t.Fatalf("progress.any_of has %d entries, want 2", len(progress.AnyOf))
	}
	assertProgress(t, progress.AnyOf[0], domain.Requirements{Upload: byteSize(3000)})
	assertProgress(t, progress.AnyOf[1], domain.Requirements{BonusPoints: new(49.5)})

	progress, _, met = evalReq(t, e, domain.Requirements{AnyOf: []domain.Requirements{
		{Upload: byteSize(5000)},
		{Upload: byteSize(1000), Uploads: new(2)},
	}})
	if !met {
		t.Errorf("second branch met: met = false, want true")
	}
	if len(progress.AnyOf) != 2 {
		t.Fatalf("progress.any_of has %d entries, want 2", len(progress.AnyOf))
	}
	assertProgress(t, progress.AnyOf[0], domain.Requirements{Upload: byteSize(3000)})
	assertProgress(t, progress.AnyOf[1], domain.Requirements{})

	// a branch that can't be checked doesn't stop another branch from meeting it
	_, _, met = evalReq(t, e, domain.Requirements{AnyOf: []domain.Requirements{
		{Custom: map[string]any{"nope": 1}},
		{Upload: byteSize(1000)},
	}})
	if !met {
		t.Errorf("uncheckable branch plus met branch: met = false, want true")
	}

	// when no branch is met, the uncheckable one is reported
	_, failed, met = evalReq(t, e, domain.Requirements{AnyOf: []domain.Requirements{
		{Custom: map[string]any{"nope": 1}},
		{Upload: byteSize(5000)},
	}})
	if met || !sameFailed(failed, []string{"custom.nope"}) {
		t.Errorf("uncheckable branch plus unmet branch: met = %v failed = %v, want unmet with [custom.nope]", met, failed)
	}

	// nested any_of
	_, _, met = evalReq(t, e, domain.Requirements{AnyOf: []domain.Requirements{
		{Upload: byteSize(5000)},
		{AnyOf: []domain.Requirements{{Ratio: new(5.0)}, {Uploads: new(3)}}},
	}})
	if !met {
		t.Errorf("nested any_of with a met branch: met = false, want true")
	}

	// an empty any_of asks for nothing
	_, _, met = evalReq(t, e, domain.Requirements{AnyOf: []domain.Requirements{}})
	if !met {
		t.Errorf("empty any_of: met = false, want true")
	}
}

// any_of sits alongside the other requirements: both it and they must hold.
func TestRequirementEvaluatorAnyOfWithOtherRequirements(t *testing.T) {
	e := NewRequirementEvaluator(joinedDaysAgo(100), reqPoint(), nil, time.Now().UTC())
	metBranch := []domain.Requirements{{Upload: byteSize(5000)}, {Uploads: new(1)}}
	unmetBranch := []domain.Requirements{{Upload: byteSize(5000)}, {Uploads: new(10)}}

	cases := []struct {
		name string
		req  domain.Requirements
		met  bool
	}{
		{"both hold", domain.Requirements{Ratio: new(1.0), AnyOf: metBranch}, true},
		{"any_of holds, ratio short", domain.Requirements{Ratio: new(3.0), AnyOf: metBranch}, false},
		{"ratio holds, any_of doesn't", domain.Requirements{Ratio: new(1.0), AnyOf: unmetBranch}, false},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			_, _, met := evalReq(t, e, c.req)
			if met != c.met {
				t.Errorf("met = %v, want %v", met, c.met)
			}
		})
	}
}

// all_of is met only when every entry is; its progression has one entry per entry, in
// order. It is how two independent "or" clauses are both required: (A or B) and (C or D).
func TestRequirementEvaluatorAllOf(t *testing.T) {
	e := NewRequirementEvaluator(joinedDaysAgo(100), reqPoint(), nil, time.Now().UTC())
	metClause := domain.Requirements{AnyOf: []domain.Requirements{{Upload: byteSize(5000)}, {Uploads: new(1)}}}
	unmetClause := domain.Requirements{AnyOf: []domain.Requirements{{Upload: byteSize(5000)}, {Uploads: new(10)}}}

	cases := []struct {
		name string
		req  domain.Requirements
		met  bool
	}{
		{"every entry met", domain.Requirements{AllOf: []domain.Requirements{metClause, {Ratio: new(1.0)}}}, true},
		{"one entry unmet", domain.Requirements{AllOf: []domain.Requirements{metClause, unmetClause}}, false},
		{"no entry met", domain.Requirements{AllOf: []domain.Requirements{unmetClause, {Ratio: new(3.0)}}}, false},
		{"entries met, other requirement short", domain.Requirements{Ratio: new(3.0), AllOf: []domain.Requirements{metClause}}, false},
		{"other requirement met, entry unmet", domain.Requirements{Ratio: new(1.0), AllOf: []domain.Requirements{unmetClause}}, false},
		{"alongside a met any_of", domain.Requirements{AnyOf: metClause.AnyOf, AllOf: []domain.Requirements{metClause}}, true},
		{"empty all_of asks for nothing", domain.Requirements{AllOf: []domain.Requirements{}}, true},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			_, _, met := evalReq(t, e, c.req)
			if met != c.met {
				t.Errorf("met = %v, want %v", met, c.met)
			}
		})
	}

	progress, _, _ := evalReq(t, e, domain.Requirements{AllOf: []domain.Requirements{{Upload: byteSize(5000)}, {Uploads: new(1)}}})
	if len(progress.AllOf) != 2 {
		t.Fatalf("progress.all_of has %d entries, want 2", len(progress.AllOf))
	}
	assertProgress(t, progress.AllOf[0], domain.Requirements{Upload: byteSize(3000)})
	assertProgress(t, progress.AllOf[1], domain.Requirements{})
}

// An all_of entry that can't be checked is reported, and the requirements are not met.
func TestRequirementEvaluatorAllOfCannotBeChecked(t *testing.T) {
	e := NewRequirementEvaluator(joinedDaysAgo(100), reqPoint(), nil, time.Now().UTC())
	_, failed, met := evalReq(t, e, domain.Requirements{AllOf: []domain.Requirements{
		{Upload: byteSize(1)},
		{Custom: map[string]any{"nope": 1}},
	}})
	if met || !sameFailed(failed, []string{"custom.nope"}) {
		t.Errorf("met = %v failed = %v, want unmet with [custom.nope]", met, failed)
	}
}

// A requirement that can't be checked is listed once however often it appears.
func TestRequirementEvaluatorFailedListedOnce(t *testing.T) {
	e := NewRequirementEvaluator(joinedDaysAgo(100), &domain.DataPoint{}, nil, time.Now().UTC())
	_, failed, met := evalReq(t, e, domain.Requirements{
		Seedsize: byteSize(1),
		AnyOf:    []domain.Requirements{{Seedsize: byteSize(2)}, {Seedsize: byteSize(3), Upload: byteSize(1)}},
	})
	if met || !slices.Equal(failed, []string{"seedsize", "upload"}) {
		t.Errorf("met = %v failed = %v, want unmet with [seedsize upload]", met, failed)
	}
}

// One evaluator is reused for every group of a tracker, so nothing may carry over between calls.
func TestRequirementEvaluatorReuse(t *testing.T) {
	e := NewRequirementEvaluator(joinedDaysAgo(100), reqPoint(), map[string]any{"adoptions": 15}, time.Now().UTC())
	_, _, _ = evalReq(t, e, domain.Requirements{
		Upload: byteSize(5000), Seedsize: byteSize(1),
		Custom: map[string]any{"nope": 1, "adoptions": 20},
		AnyOf:  []domain.Requirements{{Uploads: new(100)}},
	})
	progress, failed, met := evalReq(t, e, domain.Requirements{Upload: byteSize(1000)})
	if !met || len(failed) != 0 || !progress.IsZero() {
		t.Errorf("second evaluation: met = %v failed = %v progress = %+v, want met with nothing left", met, failed, progress)
	}
}

// --- user groups ----------------------------------------------------------------------

// tieredGroups is shaped like the LST definition: shared groups at the bottom, two tracks
// branching above them, and a shared group again above the start of the tracks.
//
//	tier 0  User
//	tier 1  Member (id "m")
//	tier 2  Lobster (seed track)   Dolphin (upload track)
//	tier 3  Ship (seed track)      Whale (no track)
func tieredGroups() []domain.UserGroup {
	return []domain.UserGroup{
		{Name: "User", Tier: 0},
		{Name: "Member", ID: new("m"), Tier: 1},
		{Name: "Lobster", Tier: 2, Track: new("seed")},
		{Name: "Ship", Tier: 3, Track: new("seed")},
		{Name: "Dolphin", Tier: 2, Track: new("upload")},
		{Name: "Whale", Tier: 3},
		{Name: "Blank Track", Tier: 2, Track: new("")},
	}
}

func inGroup(current string) *domain.Tracker {
	tr := joinedDaysAgo(100)
	tr.Definition = domain.Definition{UserGroups: tieredGroups()}
	if current != "" {
		tr.GroupEvent = &domain.GroupEvent{ToGroup: current}
	}
	return tr
}

// A user group requirement means that group or higher. A group on a track can only be
// reached along that track; a group without a track by any group at its tier or above.
func TestRequirementEvaluatorUserGroup(t *testing.T) {
	cases := []struct {
		current, required string
		met               bool
	}{
		{"User", "User", true},
		{"Member", "User", true},
		{"User", "Member", false},
		{"Member", "m", true}, // the requirement names the group by id
		{"Whale", "m", true},

		{"Ship", "Lobster", true},
		{"Lobster", "Ship", false},
		{"Lobster", "Lobster", true},
		{"Dolphin", "Lobster", false}, // other track, same tier
		{"Ship", "Dolphin", false},    // other track, higher tier
		{"Member", "Lobster", false},  // below the track

		{"Lobster", "Member", true}, // shared group below a track group
		{"Dolphin", "User", true},
		{"Ship", "Whale", true},     // shared group at the same tier
		{"Lobster", "Whale", false}, // shared group above a track group
		{"Whale", "Ship", false},    // shared group isn't on the track

		{"Blank Track", "Member", true}, // an empty track is no track
		{"Member", "Blank Track", false},
		{"Whale", "Blank Track", true},
	}
	for _, c := range cases {
		t.Run(c.current+" needs "+c.required, func(t *testing.T) {
			e := NewRequirementEvaluator(inGroup(c.current), reqPoint(), nil, time.Now().UTC())
			progress, failed, met := evalReq(t, e, domain.Requirements{UserGroup: new(c.required)})
			if met != c.met {
				t.Errorf("met = %v, want %v", met, c.met)
			}
			if len(failed) != 0 {
				t.Errorf("failed_to_check = %v, want none (the current group is known)", failed)
			}
			if progress.UserGroup != nil {
				t.Errorf("progress.user_group = %q, want unset", *progress.UserGroup)
			}
		})
	}
}

// The group requirement combines with the others like any requirement.
func TestRequirementEvaluatorUserGroupWithOtherRequirements(t *testing.T) {
	e := NewRequirementEvaluator(inGroup("Member"), reqPoint(), nil, time.Now().UTC())
	cases := []struct {
		name string
		req  domain.Requirements
		met  bool
	}{
		{"group and upload met", domain.Requirements{UserGroup: new("User"), Upload: byteSize(1000)}, true},
		{"group met, upload short", domain.Requirements{UserGroup: new("User"), Upload: byteSize(5000)}, false},
		{"upload met, group not", domain.Requirements{UserGroup: new("Whale"), Upload: byteSize(1000)}, false},
		{"group in a met any_of branch", domain.Requirements{AnyOf: []domain.Requirements{{UserGroup: new("Whale")}, {UserGroup: new("User")}}}, true},
		{"group in no met any_of branch", domain.Requirements{AnyOf: []domain.Requirements{{UserGroup: new("Whale")}, {UserGroup: new("Ship")}}}, false},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			_, _, met := evalReq(t, e, c.req)
			if met != c.met {
				t.Errorf("met = %v, want %v", met, c.met)
			}
		})
	}
}

// Without a known current group the group requirement can't be checked.
func TestRequirementEvaluatorUserGroupUnknownCurrentGroup(t *testing.T) {
	for name, tr := range map[string]*domain.Tracker{"no group event": inGroup(""), "no tracker": nil} {
		t.Run(name, func(t *testing.T) {
			e := NewRequirementEvaluator(tr, reqPoint(), nil, time.Now().UTC())
			_, failed, met := evalReq(t, e, domain.Requirements{UserGroup: new("User")})
			if met || !sameFailed(failed, []string{"user_group"}) {
				t.Errorf("met = %v failed = %v, want unmet with [user_group]", met, failed)
			}
		})
	}
}

// A group that isn't in the definition (the requirement's or the tracker's) is a problem
// with the definition. It must surface, as an error or as not checkable, never as a
// plain "not met" or as met.
func TestRequirementEvaluatorUserGroupNotInDefinition(t *testing.T) {
	cases := []struct {
		name, current, required string
	}{
		{"required group unknown", "Member", "Moderator"},
		{"current group unknown", "Moderator", "Member"},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			e := NewRequirementEvaluator(inGroup(c.current), reqPoint(), nil, time.Now().UTC())
			progress, err := e.EvaluateRequirement(domain.Requirements{UserGroup: new(c.required)})
			if err != nil {
				return
			}
			if progress.IsMet || !slices.Contains(progress.FailedToCheck, "user_group") {
				t.Errorf("met = %v failed = %v, want an error or unmet with user_group not checkable", progress.IsMet, progress.FailedToCheck)
			}
		})
	}
}

// Through the progression service: the current group comes from the stored group events.
func TestProgressionUserGroupFromGroupEvents(t *testing.T) {
	groups := []domain.UserGroup{
		{Name: "User", Tier: 0},
		{Name: "Member", Tier: 1},
		{Name: "Elite", Tier: 2},
		{Name: "Member perks", Tier: 3, Requirements: domain.Requirements{UserGroup: new("Member"), Upload: byteSize(1000)}},
		{Name: "Elite perks", Tier: 4, Requirements: domain.Requirements{UserGroup: new("Elite")}},
		{Name: "User perks", Tier: 5, Requirements: domain.Requirements{UserGroup: new("User")}},
	}
	a, tr := progressionFixture(t, groups...)
	if _, err := a.groups.IngestGroup(a.ctx, "Member", tr, time.Now()); err != nil {
		t.Fatalf("IngestGroup: %v", err)
	}
	def := tr.Definition
	tr = a.mustTracker(tr.Slug)
	tr.Definition = def
	if tr.GroupEvent == nil || tr.GroupEvent.ToGroup != "Member" {
		t.Fatalf("tracker group event = %+v, want Member", tr.GroupEvent)
	}

	got := progressionOf(t, a, tr)
	for name, want := range map[string]bool{"Member perks": true, "Elite perks": false, "User perks": true} {
		if g := got[name]; g.IsMet != want || len(g.FailedToCheck) != 0 {
			t.Errorf("%s: is_met = %v failed = %v, want is_met %v and nothing failed", name, g.IsMet, g.FailedToCheck, want)
		}
	}
}

// Account age is measured to the evaluator's now, not the wall clock, so the
// remaining time is exact and the same however long evaluation takes.
func TestRequirementEvaluatorAccountAgeUsesGivenNow(t *testing.T) {
	joined := time.Date(2026, 1, 1, 0, 0, 0, 0, time.UTC)
	now := joined.Add(10 * 24 * time.Hour)
	e := NewRequirementEvaluator(&domain.Tracker{JoinDate: &joined}, reqPoint(), nil, now)

	for range 2 {
		progress, _, met := evalReq(t, e, domain.Requirements{AccountAge: days(30)})
		if met {
			t.Fatal("30 days needed after 10: met, want unmet")
		}
		if want := *days(20); progress.AccountAge == nil || *progress.AccountAge != want {
			t.Errorf("account age left = %v, want exactly %v (20 days)", progress.AccountAge, want)
		}
		time.Sleep(1100 * time.Millisecond) // a wall-clock second passing must change nothing
	}
}
