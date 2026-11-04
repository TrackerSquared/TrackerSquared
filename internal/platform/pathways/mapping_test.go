package pathways

import (
	"context"
	"encoding/json"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"testing"

	"github.com/TrackerSquared/TrackerSquared/internal/domain"
)

// convert runs a single route through ToInvites. inviteClass is the source tracker's
// unlockInviteClass text, or "" when the dataset has none for it.
func convert(from, to, inviteClass, reqs, active string) domain.Invites {
	r := response{
		TrackerInfo: map[string]domain.Info{from: {Abbr: "SRC"}},
		RouteInfo: map[string]map[string]routeInfo{
			from: {to: {Requirements: reqs, Active: domain.ActiveInvite(active), Updated: "Jan 2026"}},
		},
	}
	if inviteClass != "" {
		r.UnlockInviteClass = map[string]unlockInvite{from: {Requirements: inviteClass}}
	}
	return r.ToInvites()
}

func route(t *testing.T, inv domain.Invites, from, to string) domain.Invite {
	t.Helper()
	tracker, ok := inv.Trackers[from]
	if !ok || tracker == nil {
		t.Fatalf("tracker %q missing from output", from)
	}
	r, ok := tracker.Invites[to]
	if !ok {
		t.Fatalf("route %s -> %s missing from output", from, to)
	}
	return r
}

// unconstrained reports whether a route carries no requirement at all, which the
// evaluator would treat as already met.
func unconstrained(r domain.Invite) bool {
	b, _ := json.Marshal(r.Metrics)
	return !r.InviteForums && string(b) == "{}"
}

func groupNames(groups []domain.UserGroup) []string {
	names := make([]string, 0, len(groups))
	for _, g := range groups {
		names = append(names, g.Name)
	}
	return names
}

// A class means that class or higher on its track, so only the name is recorded.
func TestRoute_ClassPlus(t *testing.T) {
	r := route(t, convert("Aither", "LST", "", "Prometheus+, 3 months", "Yes"), "Aither", "LST")
	assertRequirements(t, r.Text, r.Metrics, domain.Requirements{
		UserGroup:  new("Prometheus"),
		AccountAge: dur(90 * day),
	})
}

// Class names containing a space are still recognised as classes.
func TestRoute_MultiWordClassPlus(t *testing.T) {
	r := route(t, convert("Empornium", "GazelleGames", "", "Great Perv+, 3 months", "Yes"), "Empornium", "GazelleGames")
	assertRequirements(t, r.Text, r.Metrics, domain.Requirements{
		UserGroup:  new("Great Perv"),
		AccountAge: dur(90 * day),
	})
}

// "X or higher" is a class requirement, not an AnyOf of "X" and "higher".
func TestRoute_OrHigherInWords(t *testing.T) {
	r := route(t, convert("BrokenStones", "LST", "", "Elite or higher, 9 months", "Yes"), "BrokenStones", "LST")
	assertRequirements(t, r.Text, r.Metrics, domain.Requirements{
		UserGroup:  new("Elite"),
		AccountAge: dur(270 * day),
	})
}

// Exceptions-file aliases apply to class names however they're written.
func TestRoute_ClassAliasApplied(t *testing.T) {
	for _, text := range []string{"PU+", "PU"} {
		r := route(t, convert("TheGeeks", "ThePlace", "", text, "Yes"), "TheGeeks", "ThePlace")
		assertRequirements(t, r.Text, r.Metrics, domain.Requirements{UserGroup: new("Power User")})
	}
}

// "A or B" between class names means either class is accepted.
func TestRoute_ClassAlternatives(t *testing.T) {
	tests := []struct{ text, a, b string }{
		{"Whale or Sailboat", "Whale", "Sailboat"},
		{"Elite+ or VIP", "Elite", "VIP"},
	}
	for _, tt := range tests {
		r := route(t, convert("LST", "Blutopia", "", tt.text, "Yes"), "LST", "Blutopia")
		assertRequirements(t, r.Text, r.Metrics, domain.Requirements{AnyOf: []domain.Requirements{
			{UserGroup: new(tt.a)},
			{UserGroup: new(tt.b)},
		}})
	}
}

// "12 months or Elite+" offers a metric or a class: an AnyOf of the two, not a class
// literally named "12 months or Elite".
func TestRoute_ClassOrMetric(t *testing.T) {
	r := route(t, convert("Redacted", "AnimeBytes", "", "12 months or Elite+, 6 months", "Yes"), "Redacted", "AnimeBytes")
	assertRequirements(t, r.Text, r.Metrics, domain.Requirements{
		AccountAge: dur(180 * day),
		AnyOf: []domain.Requirements{
			{AccountAge: dur(360 * day)},
			{UserGroup: new("Elite")},
		},
	})
}

// A bare word that isn't understood (BTN -> BHD "Guru") must not disappear and leave
// the route looking free to take.
func TestRoute_UnrecognisedTextNotDropped(t *testing.T) {
	r := route(t, convert("BroadcasTheNet", "BeyondHD", "", "Guru", "Yes"), "BroadcasTheNet", "BeyondHD")
	if unconstrained(r) {
		t.Errorf("route %q parsed to no requirements at all", r.Text)
	}
}

// "Invite forum access" stays unresolved in the generated file: the server swaps in the
// definition's invite-forum groups at load time. The route must still carry the
// requirement rather than end up empty.
func TestRoute_InviteForumKeptUnresolved(t *testing.T) {
	inv := convert("Redacted", "Orpheus", "PU: 2 weeks, 5 torrents, 25GB upload, ratio>0.65", "Invite forum access", "Yes")
	r := route(t, inv, "Redacted", "Orpheus")
	if !r.InviteForums {
		t.Errorf("invite-forum route not marked as invite forums")
	}
	if got := mustJSON(t, r.Metrics); got != "{}" {
		t.Errorf("requirements = %s: invite classes resolved at generation time, want them left for the server", got)
	}
}

// With no invite class in the dataset for the source tracker, "Invite forum access"
// is still a requirement (e.g. a placeholder group), never an empty route.
func TestRoute_InviteForumWithoutInviteClass(t *testing.T) {
	r := route(t, convert("MidnightScene", "DarkPeers", "", "Invite forum access", "Yes"), "MidnightScene", "DarkPeers")
	if unconstrained(r) {
		t.Errorf("invite-forum route with no known invite class parsed to no requirements")
	}
}

// "None" means the route asks for nothing beyond seeing the invite thread, so it is
// treated like "Invite forum access".
func TestRoute_NoneMeansInviteForum(t *testing.T) {
	r := route(t, convert("AlphaRatio", "Racing4Everyone", "", "None", "Yes"), "AlphaRatio", "Racing4Everyone")
	if !r.InviteForums {
		t.Errorf("route %q not marked as invite forums", r.Text)
	}
}

// Thousands separators are part of the number, not fragment separators: "1,200 GiB
// upload" is 1200 GiB, not a stray "1" and 200 GiB.
func TestRoute_ThousandsSeparator(t *testing.T) {
	r := route(t, convert("DigitalCore.Club", "HomieHelpDesk", "", "7 months, 1,200 GiB upload", "Yes"), "DigitalCore.Club", "HomieHelpDesk")
	assertRequirements(t, r.Text, r.Metrics, domain.Requirements{
		Upload:     size(1200 << 30),
		AccountAge: dur(210 * day),
	})
}

// Upstream mixes "Yes" and "yes"; the output is lower case. This goes through JSON
// decoding, which is where the normalisation happens.
func TestRoute_ActiveNormalised(t *testing.T) {
	for _, active := range []string{"Yes", "yes", "YES"} {
		inv, _ := getJSON(t, `{
			"trackerInfo": {"Upload.cx": {"abbr": "ULCX"}},
			"unlockInviteClass": {},
			"routeInfo": {"Upload.cx": {"HomieHelpDesk": {"days": 180, "reqs": "6 months", "active": "`+active+`", "updated": "Aug 2026"}}}
		}`)
		if r := route(t, inv, "Upload.cx", "HomieHelpDesk"); r.Active != "yes" {
			t.Errorf("active %q normalised to %q, want %q", active, r.Active, "yes")
		}
	}
}

func TestInviteGroups_NamesTrimmed(t *testing.T) {
	g := unlockInvite{Requirements: "Prometheus: 8 months, 5 uploads; Titan: 2 years, 20 uploads"}.parseGroups()
	if got := groupNames(g); len(got) != 2 || got[0] != "Prometheus" || got[1] != "Titan" {
		t.Errorf("group names = %q, want [Prometheus Titan]", got)
	}
}

// Classes written as "A: ... or B: ..." are two invite classes.
func TestInviteGroups_OrSeparatedClasses(t *testing.T) {
	g := unlockInvite{Requirements: "Great Perv: 8 weeks, 100 GB upload, 5 torrents, ratio>1.05 or Sextreme Perv: 13 weeks, 1 TB upload, 50 torrents, ratio>1.05"}.parseGroups()
	if got := groupNames(g); len(got) != 2 || got[0] != "Great Perv" || got[1] != "Sextreme Perv" {
		t.Errorf("group names = %q, want [Great Perv Sextreme Perv]", got)
	}
}

// Text without a "Class:" prefix must not produce a nameless group.
func TestInviteGroups_NoEmptyNames(t *testing.T) {
	for _, text := range []string{
		"Invite forum access",
		"BluExtremist: 3 months, 20TiB upload, ratio>=0.4, or BluSeeder+: 1 month, 5TiB seedsize, avg seedtime>=1 month, ratio>=0.4",
	} {
		for _, g := range (unlockInvite{Requirements: text}).parseGroups() {
			if strings.TrimSpace(g.Name) == "" {
				t.Errorf("parseGroups(%q) produced a group with no name", text)
			}
		}
	}
}

// Over the real dataset, no route ends up with zero requirements unless upstream says
// it has none.
func TestFullDataset_NoRouteSilentlyUnconstrained(t *testing.T) {
	inv, _, err := NewFilePathway("../../../pathways/trackers.json").Get(context.Background())
	if err != nil {
		t.Fatalf("Get: %v", err)
	}
	var bad []string
	for from, tracker := range inv.Trackers {
		for to, r := range tracker.Invites {
			if r.Text != "None" && unconstrained(r) {
				bad = append(bad, from+" -> "+to+": "+r.Text)
			}
		}
	}
	sort.Strings(bad)
	if len(bad) > 0 {
		t.Errorf("%d routes parsed to no requirements:\n%s", len(bad), strings.Join(bad, "\n"))
	}
}

// Over the real dataset, no AnyOf contains an empty alternative: the evaluator treats an
// empty requirement as met, which would make the whole AnyOf met.
func TestFullDataset_NoEmptyAlternatives(t *testing.T) {
	inv, _, err := NewFilePathway("../../../pathways/trackers.json").Get(context.Background())
	if err != nil {
		t.Fatalf("Get: %v", err)
	}
	var bad []string
	for from, tracker := range inv.Trackers {
		for to, r := range tracker.Invites {
			if hasEmptyAlternative(r.Metrics) {
				bad = append(bad, from+" -> "+to+": "+r.Text)
			}
		}
	}
	sort.Strings(bad)
	if len(bad) > 0 {
		t.Errorf("%d routes have an empty AnyOf alternative:\n%s", len(bad), strings.Join(bad, "\n"))
	}
}

func hasEmptyAlternative(r domain.Requirements) bool {
	for _, alt := range r.AnyOf {
		if alt.IsZero() || hasEmptyAlternative(alt) {
			return true
		}
	}
	return false
}

// getJSON writes raw upstream JSON to a temp file and runs it through the getter.
func getJSON(t *testing.T, raw string) (domain.Invites, Report) {
	t.Helper()
	path := filepath.Join(t.TempDir(), "trackers.json")
	if err := os.WriteFile(path, []byte(raw), 0o600); err != nil {
		t.Fatalf("write: %v", err)
	}
	inv, report, err := NewFilePathway(path).Get(context.Background())
	if err != nil {
		t.Fatalf("Get: %v", err)
	}
	return inv, report
}

// A tracker that upstream only lists as an invite destination still gets an entry, with
// empty info, so every route leads somewhere.
func TestDestination_WithoutInfoGetsEntry(t *testing.T) {
	inv := convert("Aither", "HDPlus", "", "Power User, 3 months", "Yes")
	tracker, ok := inv.Trackers["HDPlus"]
	if !ok || tracker == nil {
		t.Fatalf("HDPlus is an invite destination but has no entry")
	}
	if tracker.Info != (domain.Info{}) {
		t.Errorf("HDPlus info = %+v, want empty", tracker.Info)
	}
	if len(tracker.Invites) != 0 {
		t.Errorf("HDPlus invites = %v, want none", tracker.Invites)
	}
	route(t, inv, "Aither", "HDPlus")
}

// A destination that does have tracker info keeps it.
func TestDestination_WithInfoKept(t *testing.T) {
	r := response{
		TrackerInfo: map[string]domain.Info{
			"Aither": {Abbr: "ATH"},
			"LST":    {Abbr: "LST", Country: "US"},
		},
		RouteInfo: map[string]map[string]routeInfo{
			"Aither": {"LST": {Requirements: "Power User", Active: "Yes"}},
		},
	}
	inv := r.ToInvites()
	if got := inv.Trackers["LST"].Info; got != (domain.Info{Abbr: "LST", Country: "US"}) {
		t.Errorf("LST info = %+v, want the info from trackerInfo", got)
	}
}

// A tracker with no info that is both a destination and a source keeps its own routes
// out (BroadCity in the real dataset).
func TestDestination_WithoutInfoKeepsRoutesOut(t *testing.T) {
	r := response{
		TrackerInfo: map[string]domain.Info{
			"Aither":   {Abbr: "ATH"},
			"PTerClub": {Abbr: "PTC"},
		},
		RouteInfo: map[string]map[string]routeInfo{
			"Aither":    {"BroadCity": {Requirements: "Power User", Active: "Yes"}},
			"BroadCity": {"PTerClub": {Requirements: "Elite, 4 months", Active: "Yes"}},
		},
	}
	inv := r.ToInvites()
	route(t, inv, "Aither", "BroadCity")
	route(t, inv, "BroadCity", "PTerClub")
}

// A route marked Removed or Abandoned is dropped, so it doesn't make its destination a
// tracker: the entry would have no info and no routes in or out.
func TestDestination_OnlyRemovedRoutesNoEntry(t *testing.T) {
	for _, reqs := range []string{"Removed", "Abandoned"} {
		inv := convert("seedpool", "White Rabbit Network", "", reqs, "No")
		if _, ok := inv.Trackers["White Rabbit Network"]; ok {
			t.Errorf("%s route: White Rabbit Network has an entry, want none", reqs)
		}
	}
}

// Over the real dataset, every route's destination has a tracker entry.
func TestFullDataset_EveryDestinationHasEntry(t *testing.T) {
	inv, _, err := NewFilePathway("../../../pathways/trackers.json").Get(context.Background())
	if err != nil {
		t.Fatalf("Get: %v", err)
	}
	var bad []string
	for from, tracker := range inv.Trackers {
		for to := range tracker.Invites {
			if _, ok := inv.Trackers[to]; !ok {
				bad = append(bad, from+" -> "+to)
			}
		}
	}
	sort.Strings(bad)
	if len(bad) > 0 {
		t.Errorf("%d routes lead to a tracker with no entry:\n%s", len(bad), strings.Join(bad, "\n"))
	}
}

// Over the real dataset, every tracker entry is reachable or has somewhere to go: an entry
// with no info, no routes in and no routes out is a ghost.
func TestFullDataset_NoGhostEntries(t *testing.T) {
	inv, _, err := NewFilePathway("../../../pathways/trackers.json").Get(context.Background())
	if err != nil {
		t.Fatalf("Get: %v", err)
	}
	routedTo := map[string]bool{}
	for _, tracker := range inv.Trackers {
		for to := range tracker.Invites {
			routedTo[to] = true
		}
	}
	var bad []string
	for name, tracker := range inv.Trackers {
		if tracker.Info == (domain.Info{}) && len(tracker.Invites) == 0 && !routedTo[name] {
			bad = append(bad, name)
		}
	}
	sort.Strings(bad)
	if len(bad) > 0 {
		t.Errorf("%d entries have no info and no routes in or out: %s", len(bad), strings.Join(bad, ", "))
	}
}

// A route naming a tracker's invite class must name it as the invite class does, or the
// two can't be matched. Cathode-Ray.Tube's invite class is "Analog Ace"; its route to
// OldToonsWorld says "Analog Ace user or higher".
func TestRouteClass_MatchesInviteClassName(t *testing.T) {
	inv := convert("Cathode-Ray.Tube", "OldToonsWorld",
		"Analog Ace: 16 weeks, 5 TiB upload, 5 uploads, 20 forum posts, ratio 1.5",
		"Analog Ace user or higher", "Yes")
	r := route(t, inv, "Cathode-Ray.Tube", "OldToonsWorld")
	if got := r.Metrics.Groups(); len(got) != 1 || got[0] != "Analog Ace" {
		t.Errorf("route classes = %q, want [Analog Ace]", got)
	}
}
