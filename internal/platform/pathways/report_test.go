package pathways

import (
	"context"
	"reflect"
	"strings"
	"testing"
)

// Each run produces its own report. Counts and issues from an earlier run must not
// carry over into the next one.
func TestReport_IndependentPerRun(t *testing.T) {
	_, first, err := NewFilePathway("redToAnt.json").Get(context.Background())
	if err != nil {
		t.Fatalf("Get: %v", err)
	}
	_, second, err := NewFilePathway("redToAnt.json").Get(context.Background())
	if err != nil {
		t.Fatalf("Get: %v", err)
	}
	if !reflect.DeepEqual(first.Counts, second.Counts) {
		t.Errorf("counts differ between identical runs: first %+v, second %+v", first.Counts, second.Counts)
	}
	if len(first.Issues) != len(second.Issues) {
		t.Errorf("issues differ between identical runs: first %d, second %d", len(first.Issues), len(second.Issues))
	}
}

// An invite class that can't be parsed is reported against its tracker.
func TestReport_SkippedInviteClassNamesTracker(t *testing.T) {
	_, report := getJSON(t, `{
		"trackerInfo": {"JPopsuki": {"abbr": "JPS"}},
		"unlockInviteClass": {"JPopsuki": [0, "members who have been around a while"]},
		"routeInfo": {}
	}`)
	for _, issue := range report.Issues {
		if issue.Tracker == "JPopsuki" {
			return
		}
	}
	t.Errorf("no issue reported for JPopsuki's invite class; issues = %+v", report.Issues)
}

// An invite class of just "Invite forum access" names no class to reach, so it is
// counted rather than reported as text that doesn't match the expected structure.
func TestReport_InviteClassWithoutRequirementsCounted(t *testing.T) {
	_, report := getJSON(t, `{
		"trackerInfo": {"JPopsuki": {"abbr": "JPS"}},
		"unlockInviteClass": {"JPopsuki": [0, "Invite forum access"]},
		"routeInfo": {}
	}`)
	if report.Counts.NoReqsForForumSpecified != 1 {
		t.Errorf("no_reqs_for_forum_specified = %d, want 1", report.Counts.NoReqsForForumSpecified)
	}
	for _, issue := range report.Issues {
		if issue.Tracker == "JPopsuki" {
			t.Errorf("JPopsuki's invite class reported as an issue: %+v", issue)
		}
	}
}

// Sources with routes but no trackerInfo (RuTracker, BroadCity) are left out of the
// output, and the report says so.
func TestReport_SourceMissingFromTrackerInfo(t *testing.T) {
	inv, report := getJSON(t, `{
		"trackerInfo": {},
		"unlockInviteClass": {},
		"routeInfo": {"RuTracker": {"TeamHD": {"days": 365, "reqs": "1 year", "active": "Yes", "updated": "Jul 2026"}}}
	}`)
	if _, ok := inv.Trackers["RuTracker"]; ok {
		t.Errorf("RuTracker is in the output; want it left out")
	}
	for _, issue := range report.Issues {
		if issue.Tracker == "RuTracker" {
			return
		}
	}
	t.Errorf("no issue reported for RuTracker; issues = %+v", report.Issues)
}

// Route text that became a manual item is listed for review, identifying both the
// tracker and the route it came from.
func TestReport_ManualRequirementNamesTrackerAndRoute(t *testing.T) {
	_, report := getJSON(t, `{
		"trackerInfo": {"Empornium": {"abbr": "EMP"}},
		"unlockInviteClass": {},
		"routeInfo": {"Empornium": {"Immortal-s": {"days": 0, "reqs": "Backstory", "active": "Yes", "updated": "Nov 2024"}}}
	}`)
	for _, issue := range report.Issues {
		if strings.Contains(issue.Message, "Backstory") {
			if issue.Tracker != "Empornium" || issue.Route != "Immortal-s" {
				t.Errorf("issue for %q has tracker %q, route %q; want Empornium, Immortal-s", "Backstory", issue.Tracker, issue.Route)
			}
			return
		}
	}
	t.Errorf("no issue reported for manual requirement %q; issues = %+v", "Backstory", report.Issues)
}

// A fragment mapped to a custom metric has been understood, so it isn't listed for
// manual review.
func TestReport_MappedCustomMetricNotReported(t *testing.T) {
	_, report := getJSON(t, `{
		"trackerInfo": {"Anthelion": {"abbr": "ANT"}},
		"unlockInviteClass": {},
		"routeInfo": {"Anthelion": {"BeyondHD": {"days": 0, "reqs": "10 adoptions, 1 year", "active": "Yes", "updated": "Feb 2026"}}}
	}`)
	for _, issue := range report.Issues {
		if strings.Contains(issue.Message, "adoptions") {
			t.Errorf("mapped custom metric reported as an issue: %+v", issue)
		}
	}
}
