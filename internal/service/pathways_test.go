package service

import (
	"slices"
	"testing"
	"time"

	"github.com/TrackerSquared/TrackerSquared/internal/domain"
	"github.com/TrackerSquared/TrackerSquared/internal/platform/units"
)

// Pathways: which classes a route needs (requiredGroups), and how far the user is from
// the route and those classes (getRouteProgression / getGroupProgression).

const pDay = 24 * time.Hour

func pAge(d time.Duration) *units.Duration { return new(units.GetDuration(d)) }

var inviteUnlock = []domain.Unlock{{Type: domain.InviteForumsUnlock}}

func pGroup(name string, tier int, track string, req domain.Requirements, unlocks []domain.Unlock) domain.UserGroup {
	g := domain.UserGroup{Name: name, Tier: tier, Requirements: req, Unlocks: unlocks}
	if track != "" {
		g.Track = new(track)
	}
	return g
}

// lstGroups is a cut-down LST: one untracked class, then two tracks that both unlock
// the invite forums.
func lstGroups() []domain.UserGroup {
	return []domain.UserGroup{
		pGroup("Crab", 1, "", domain.Requirements{Ratio: new(0.4)}, nil),
		pGroup("Dolphin", 3, "Upload Path", domain.Requirements{AccountAge: pAge(90 * pDay)}, nil),
		pGroup("Whale", 4, "Upload Path", domain.Requirements{AccountAge: pAge(120 * pDay), Uploads: new(10)}, inviteUnlock),
		pGroup("Leviathan", 5, "Upload Path", domain.Requirements{AccountAge: pAge(365 * pDay), Uploads: new(15)}, inviteUnlock),
		pGroup("Lobster", 3, "Seedsize Path", domain.Requirements{AccountAge: pAge(60 * pDay)}, nil),
		pGroup("Sailboat", 4, "Seedsize Path", domain.Requirements{AccountAge: pAge(180 * pDay), Ratio: new(1.0)}, inviteUnlock),
		pGroup("Ship", 5, "Seedsize Path", domain.Requirements{AccountAge: pAge(365 * pDay), Ratio: new(1.5)}, inviteUnlock),
	}
}

// pathwayInviteGroups is what the pathways data knows about a tracker's invite classes.
func pathwayInviteGroups() []domain.UserGroup {
	return []domain.UserGroup{
		{Name: "Prometheus", Requirements: domain.Requirements{AccountAge: pAge(240 * pDay)}},
		{Name: "Titan", Requirements: domain.Requirements{AccountAge: pAge(730 * pDay)}},
	}
}

func groupNames(groups []domain.UserGroup) []string {
	out := []string{}
	for _, g := range groups {
		out = append(out, g.Name)
	}
	slices.Sort(out)
	return out
}

func TestRequiredGroups(t *testing.T) {
	s := &PathwayService{}
	cases := []struct {
		name         string
		invite       domain.Invite
		defGroups    []domain.UserGroup
		inviteGroups []domain.UserGroup
		want         []string
	}{
		{
			"named class from the definition",
			domain.Invite{Metrics: domain.Requirements{UserGroup: new("Whale")}},
			lstGroups(), nil,
			[]string{"Whale"},
		},
		{
			"named class only in the pathways data",
			domain.Invite{Metrics: domain.Requirements{UserGroup: new("Titan")}},
			nil, pathwayInviteGroups(),
			[]string{"Titan"},
		},
		{
			"either of two named classes",
			domain.Invite{Metrics: domain.Requirements{AnyOf: []domain.Requirements{
				{UserGroup: new("Whale")}, {UserGroup: new("Sailboat")},
			}}},
			lstGroups(), nil,
			[]string{"Sailboat", "Whale"},
		},
		{
			"invite forum access uses the lowest invite class on each track",
			domain.Invite{InviteForums: true},
			lstGroups(), nil,
			[]string{"Sailboat", "Whale"},
		},
		{
			"no class named still needs invite forum access",
			domain.Invite{Metrics: domain.Requirements{AccountAge: pAge(90 * pDay)}},
			lstGroups(), nil,
			[]string{"Sailboat", "Whale"},
		},
		{
			"definition without invite classes falls back to the pathways data",
			domain.Invite{InviteForums: true},
			[]domain.UserGroup{pGroup("User", 0, "", domain.Requirements{}, nil)}, pathwayInviteGroups(),
			[]string{"Prometheus", "Titan"},
		},
		{
			"no definition uses the pathways data",
			domain.Invite{InviteForums: true},
			nil, pathwayInviteGroups(),
			[]string{"Prometheus", "Titan"},
		},
		{
			"nothing known about the tracker",
			domain.Invite{InviteForums: true},
			nil, nil,
			[]string{},
		},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			got := groupNames(s.requiredGroups(tc.invite, tc.defGroups, tc.inviteGroups))
			if !slices.Equal(got, tc.want) {
				t.Errorf("requiredGroups = %v, want %v", got, tc.want)
			}
		})
	}
}

// The definition is the better source: when it and the pathways data both know a class,
// the definition's requirements are used.
func TestRequiredGroupsPrefersDefinition(t *testing.T) {
	s := &PathwayService{}
	def := []domain.UserGroup{pGroup("Prometheus", 3, "", domain.Requirements{AccountAge: pAge(200 * pDay)}, inviteUnlock)}
	got := s.requiredGroups(domain.Invite{Metrics: domain.Requirements{UserGroup: new("Prometheus")}}, def, pathwayInviteGroups())
	if len(got) != 1 {
		t.Fatalf("requiredGroups returned %v, want one group", groupNames(got))
	}
	if got[0].Requirements.AccountAge == nil || *got[0].Requirements.AccountAge != *pAge(200 * pDay) {
		t.Errorf("Prometheus requirements = %+v, want the definition's (200 days)", got[0].Requirements)
	}
}

// lstSnapshot is a member of the cut-down LST who joined daysAgo days ago, is currently
// in group (empty for no group event) and has the given data point.
func lstSnapshot(daysAgo int, group string, dp *domain.DataPoint) domain.Snapshot {
	joined := time.Now().UTC().Add(-time.Duration(daysAgo) * pDay)
	tr := &domain.Tracker{
		Slug: "lst", Name: "my lst", JoinDate: &joined,
		Definition: domain.Definition{Name: "LST", UserGroups: lstGroups()},
	}
	if group != "" {
		tr.GroupEvent = &domain.GroupEvent{TrackerSlug: "lst", ToGroup: group}
	}
	return domain.Snapshot{Tracker: tr, DataPoint: dp, CustomMetrics: map[string]any{}, Taken: time.Now().UTC()}
}

// lstPoint: ratio 2, 20 uploads.
func lstPoint() *domain.DataPoint {
	return &domain.DataPoint{TrackerSlug: "lst", Upload: new(int64(2000)), Download: new(int64(1000)), Uploads: new(20)}
}

func whaleOrSailboat() []domain.UserGroup {
	var out []domain.UserGroup
	for _, g := range lstGroups() {
		if g.Name == "Whale" || g.Name == "Sailboat" {
			out = append(out, g)
		}
	}
	return out
}

func routeProgression(t *testing.T, snapshot domain.Snapshot, route domain.Route) domain.RouteProgression {
	t.Helper()
	rp, err := GetRouteProgression(snapshot, route)
	if err != nil {
		t.Fatalf("getRouteProgression: %v", err)
	}
	return rp
}

func TestGroupProgressionHeldClass(t *testing.T) {
	cases := []struct {
		name    string
		current string
	}{
		{"holds the required class", "Whale"},
		{"holds a higher class on the same track", "Leviathan"},
		{"holds a required class on the other track", "Ship"},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			// Only 10 days in: the class requirements aren't met, but the reported class is
			// what counts.
			snap := lstSnapshot(10, tc.current, lstPoint())
			rp := routeProgression(t, snap, domain.Route{ReqGroups: whaleOrSailboat()})

			if len(rp.GroupProgression) == 0 {
				t.Fatalf("no group progression, want the held class")
			}
			for _, g := range rp.GroupProgression {
				if !g.IsMet {
					t.Errorf("group %s not met, want met: %s is held", g.Name, tc.current)
				}
			}
			if cost := domain.Resolve(domain.Requirements{}, rp.GroupsRemaining()).Cost(); cost != 0 {
				t.Errorf("held class costs %vh, want 0", cost)
			}
		})
	}
}

// Holding a class on another track, or a lower class, is not holding the required one,
// so progress towards each required class is shown.
func TestGroupProgressionClassNotHeld(t *testing.T) {
	cases := []struct {
		name    string
		current string
	}{
		{"lower class on the same track", "Dolphin"},
		{"untracked lower class", "Crab"},
		{"no group known", ""},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			snap := lstSnapshot(30, tc.current, lstPoint())
			rp := routeProgression(t, snap, domain.Route{ReqGroups: whaleOrSailboat()})

			if got := groupNames(groupsOf(rp)); !slices.Equal(got, []string{"Sailboat", "Whale"}) {
				t.Fatalf("group progression for %v, want Sailboat and Whale", got)
			}
			for _, g := range rp.GroupProgression {
				if g.IsMet {
					t.Errorf("group %s met after 30 days, want not met", g.Name)
				}
				if g.Remaining.AccountAge == nil {
					t.Errorf("group %s has no remaining account age", g.Name)
				}
			}
			// Whale needs 120 days, so 90 remain; Sailboat needs 180, so 150 remain.
			want := (90 * pDay).Hours()
			if got := domain.Resolve(domain.Requirements{}, rp.GroupsRemaining()).Cost(); got < want-1 || got > want+1 {
				t.Errorf("class cost = %vh, want about %vh (the cheaper of the two)", got, want)
			}
		})
	}
}

// A9: a class counts as met only when it is held. Meeting its requirements before being
// promoted (promotion lag) isn't holding it, so it is reported not met. Only the classes
// whose requirements are met are kept, with nothing measurable left, so the hop costs
// nothing while promotion is pending.
func TestGroupProgressionRequirementsMetButNotPromoted(t *testing.T) {
	// 150 days with 20 uploads meets Whale (120 days, 10 uploads) but not Sailboat (180 days).
	snap := lstSnapshot(150, "Dolphin", lstPoint())
	rp := routeProgression(t, snap, domain.Route{ReqGroups: whaleOrSailboat()})

	if got := groupNames(groupsOf(rp)); !slices.Equal(got, []string{"Whale"}) {
		t.Fatalf("group progression for %v, want only Whale", got)
	}
	if rp.GroupProgression[0].IsMet {
		t.Errorf("Whale met, want not met: Dolphin is held, not Whale")
	}
	if !rp.GroupProgression[0].IsEligible {
		t.Errorf("Whale not eligible, want eligible: its requirements are met, promotion is pending")
	}
	if rp.IsMet {
		t.Errorf("route met, want not met while promotion is pending")
	}
	if cost := domain.Resolve(domain.Requirements{}, rp.GroupsRemaining()).Cost(); cost != 0 {
		t.Errorf("class cost = %vh, want 0: Whale's requirements are met", cost)
	}
}

// A9: an invite naming a class (user_group: Ship) and its group progression must agree on
// whether that class is held. Meeting Ship's requirements while still a Sailboat holds
// neither.
func TestGroupProgressionAgreesWithInviteClass(t *testing.T) {
	var ship []domain.UserGroup
	for _, g := range lstGroups() {
		if g.Name == "Ship" {
			ship = append(ship, g)
		}
	}
	route := domain.Route{
		Invite:    domain.Invite{Metrics: domain.Requirements{UserGroup: new("Ship")}},
		ReqGroups: ship,
	}
	cases := []struct {
		name    string
		current string
		met     bool
	}{
		// 400 days with ratio 2 meets Ship's 365 days and ratio 1.5.
		{"Ship requirements met, still Sailboat", "Sailboat", false},
		{"Ship held", "Ship", true},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			rp := routeProgression(t, lstSnapshot(400, tc.current, lstPoint()), route)
			if rp.Progress.IsMet != tc.met {
				t.Errorf("invite user_group: Ship met = %v, want %v", rp.Progress.IsMet, tc.met)
			}
			if len(rp.GroupProgression) == 0 {
				t.Fatalf("no group progression, want Ship")
			}
			for _, g := range rp.GroupProgression {
				if g.IsMet != tc.met {
					t.Errorf("group %s met = %v, want %v (agreeing with the invite)", g.Name, g.IsMet, tc.met)
				}
				// Ship's requirements are met either way; it is only eligible while not held.
				if g.IsEligible != !tc.met {
					t.Errorf("group %s eligible = %v, want %v", g.Name, g.IsEligible, !tc.met)
				}
			}
			if rp.IsMet != tc.met {
				t.Errorf("route met = %v, want %v", rp.IsMet, tc.met)
			}
		})
	}
}

// Issue 5: a class met by stats alone must be distinguishable from an unmet one, so the
// UI can say "requirements met, promotion pending". is_met means the class (or better) is
// held; is_eligible means its requirements are met but it isn't held yet. The two never
// both hold.
func TestGroupProgressionEligible(t *testing.T) {
	cases := []struct {
		name     string
		daysAgo  int
		current  string
		met      bool
		eligible bool
	}{
		// 10 days in: neither Whale's nor Sailboat's requirements are met.
		{"class held below its requirements", 10, "Whale", true, false},
		// 400 days with ratio 2 and 20 uploads meets Whale's requirements as well.
		{"class held and its requirements met", 400, "Whale", true, false},
		// Sailboat is held; Whale's requirements are also met, but holding one class is
		// what the route needs, so only the held class is shown.
		{"class held, other track's requirements met", 400, "Sailboat", true, false},
		// 150 days meets Whale (120 days, 10 uploads) but not Sailboat (180 days).
		{"requirements met, promotion pending", 150, "Dolphin", false, true},
		{"requirements met, no group known", 150, "", false, true},
		{"requirements met, current group unknown to the definition", 150, "Retired Moderator", false, true},
		{"requirements not met", 30, "Dolphin", false, false},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			rp := routeProgression(t, lstSnapshot(tc.daysAgo, tc.current, lstPoint()), domain.Route{ReqGroups: whaleOrSailboat()})
			if len(rp.GroupProgression) == 0 {
				t.Fatalf("no group progression, want Whale and/or Sailboat")
			}
			for _, g := range rp.GroupProgression {
				if g.IsMet != tc.met || g.IsEligible != tc.eligible {
					t.Errorf("group %s: is_met = %v, is_eligible = %v; want is_met = %v, is_eligible = %v",
						g.Name, g.IsMet, g.IsEligible, tc.met, tc.eligible)
				}
			}
			if rp.IsMet != tc.met {
				t.Errorf("route met = %v, want %v: an eligible class isn't a held one", rp.IsMet, tc.met)
			}
		})
	}
}

// A current group the definition doesn't know can't be compared, so the classes are
// judged by their requirements instead of the route being dropped.
func TestGroupProgressionUnknownCurrentGroup(t *testing.T) {
	snap := lstSnapshot(30, "Retired Moderator", lstPoint())
	rp := routeProgression(t, snap, domain.Route{ReqGroups: whaleOrSailboat()})
	if got := groupNames(groupsOf(rp)); !slices.Equal(got, []string{"Sailboat", "Whale"}) {
		t.Errorf("group progression for %v, want Sailboat and Whale judged by requirements", got)
	}
}

func TestGroupProgressionNoRequiredGroups(t *testing.T) {
	snap := lstSnapshot(30, "Whale", lstPoint())
	rp := routeProgression(t, snap, domain.Route{})
	if len(rp.GroupProgression) != 0 {
		t.Errorf("group progression = %+v, want none", rp.GroupProgression)
	}
}

// The route's own requirements are evaluated against the member's stats.
func TestRouteProgressionRouteRequirements(t *testing.T) {
	cases := []struct {
		name    string
		metrics domain.Requirements
		daysAgo int
		met     bool
	}{
		{"account age met", domain.Requirements{AccountAge: pAge(90 * pDay)}, 100, true},
		{"account age not met", domain.Requirements{AccountAge: pAge(365 * pDay)}, 100, false},
		{"ratio met", domain.Requirements{Ratio: new(1.5)}, 100, true},
		{"ratio not met", domain.Requirements{Ratio: new(3.0)}, 100, false},
		{"uploads not met", domain.Requirements{Uploads: new(200)}, 100, false},
		{"no requirements", domain.Requirements{}, 100, true},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			snap := lstSnapshot(tc.daysAgo, "Whale", lstPoint())
			rp := routeProgression(t, snap, domain.Route{Invite: domain.Invite{Metrics: tc.metrics}})
			if rp.Progress.IsMet != tc.met {
				t.Errorf("route met = %v, want %v (remaining %+v)", rp.Progress.IsMet, tc.met, rp.Progress.Remaining)
			}
		})
	}
}

// What is left of an unmet route is what the first hop costs: 365 days needed after 100
// days leaves 265.
func TestRouteProgressionRemainingAccountAge(t *testing.T) {
	snap := lstSnapshot(100, "Whale", lstPoint())
	rp := routeProgression(t, snap, domain.Route{Invite: domain.Invite{Metrics: domain.Requirements{AccountAge: pAge(365 * pDay)}}})
	want := (265 * pDay).Hours()
	if got := rp.Progress.Remaining.Cost(); got < want-1 || got > want+1 {
		t.Errorf("remaining cost = %vh, want about %vh", got, want)
	}
}

// A route needing a class the definition doesn't know can't be checked: it isn't met,
// it's reported as unchecked, and it isn't an error that drops the route.
func TestRouteProgressionUnknownRequiredClass(t *testing.T) {
	snap := lstSnapshot(100, "Whale", lstPoint())
	rp, err := GetRouteProgression(snap, domain.Route{Invite: domain.Invite{Metrics: domain.Requirements{UserGroup: new("Kraken")}}})
	if err != nil {
		t.Fatalf("getRouteProgression: %v, want no error", err)
	}
	if rp.Progress.IsMet {
		t.Errorf("route met, want not met")
	}
	if !slices.Contains(rp.Progress.FailedToCheck, "user_group") {
		t.Errorf("failed_to_check = %v, want user_group", rp.Progress.FailedToCheck)
	}
}

// A required class is checked against the reported class, so a member who holds it
// meets the route even below the class's requirements.
func TestRouteProgressionNamedClassHeld(t *testing.T) {
	snap := lstSnapshot(10, "Leviathan", lstPoint())
	rp := routeProgression(t, snap, domain.Route{Invite: domain.Invite{Metrics: domain.Requirements{UserGroup: new("Whale")}}})
	if !rp.Progress.IsMet {
		t.Errorf("route needing Whale not met for a Leviathan (remaining %+v, failed %v)", rp.Progress.Remaining, rp.Progress.FailedToCheck)
	}
}

// Without stats the route can't be checked, but the route is still returned.
func TestRouteProgressionNoDataPoint(t *testing.T) {
	snap := lstSnapshot(100, "Whale", nil)
	rp := routeProgression(t, snap, domain.Route{Invite: domain.Invite{Metrics: domain.Requirements{Ratio: new(1.0)}}})
	if rp.Progress.IsMet {
		t.Errorf("route met without any stats, want not met")
	}
	if !slices.Contains(rp.Progress.FailedToCheck, "ratio") {
		t.Errorf("failed_to_check = %v, want ratio", rp.Progress.FailedToCheck)
	}
}

func groupsOf(rp domain.RouteProgression) []domain.UserGroup {
	out := []domain.UserGroup{}
	for _, g := range rp.GroupProgression {
		out = append(out, g.UserGroup)
	}
	return out
}

// Every snapshot in one set is taken at the same moment, so two trackers with
// equal requirements always get equal costs.
func TestGetSnapshotsShareOneMoment(t *testing.T) {
	a := newTestApp(t)
	for _, slug := range []string{"one", "two", "three"} {
		a.seedTracker(slug, true)
	}

	before := time.Now().UTC()
	snaps, err := a.progression.GetSnapshots(a.ctx)
	if err != nil {
		t.Fatalf("GetSnapshots: %v", err)
	}
	if len(snaps) != 3 {
		t.Fatalf("snapshots = %d, want 3", len(snaps))
	}
	var taken time.Time
	for name, s := range snaps {
		if s.Taken.Before(before) || s.Taken.After(time.Now().UTC()) {
			t.Errorf("%s taken = %v, want during the call", name, s.Taken)
		}
		if taken.IsZero() {
			taken = s.Taken
		} else if !s.Taken.Equal(taken) {
			t.Errorf("%s taken = %v, want the same moment as the others (%v)", name, s.Taken, taken)
		}
	}
}
