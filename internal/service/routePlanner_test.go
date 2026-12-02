package service

import (
	"errors"
	"math"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/TrackerSquared/TrackerSquared/internal/domain"
	"github.com/TrackerSquared/TrackerSquared/internal/platform/units"
)

// The route planner finds the cheapest way from the trackers the user is in to a
// destination. A hop out of a tracker the user is in costs what is left for them; a hop
// out of a tracker they'd still have to join costs its full requirements, since they'd
// start there with a new account. Cost is time, so the total is how long until the
// destination can be applied to.

// member is a snapshot for a tracker the user joined daysAgo days ago, currently in
// group (empty for none), with ratio 2 and 20 uploads.
func member(name string, daysAgo int, group string, groups []domain.UserGroup) domain.Snapshot {
	joined := time.Now().UTC().Add(-time.Duration(daysAgo) * pDay)
	tr := &domain.Tracker{
		Slug: name, Name: "my " + name, JoinDate: &joined,
		Definition: domain.Definition{Name: name, UserGroups: groups},
	}
	if group != "" {
		tr.GroupEvent = &domain.GroupEvent{ToGroup: group}
	}
	return domain.Snapshot{Tracker: tr, DataPoint: lstPoint(), CustomMetrics: map[string]any{}, Taken: time.Now().UTC()}
}

func members(snaps ...domain.Snapshot) map[string]domain.Snapshot {
	out := map[string]domain.Snapshot{}
	for _, s := range snaps {
		out[s.Tracker.Definition.Name] = s
	}
	return out
}

// route is a route as the pathways service builds it: its cost is the full requirements
// of the route and the class it needs.
func route(from, to string, metrics domain.Requirements, groups []domain.UserGroup) domain.Route {
	return domain.Route{
		From:      from,
		To:        to,
		Invite:    domain.Invite{Metrics: metrics, Active: "yes"},
		ReqGroups: groups,
		Cost:      domain.Resolve(metrics, groups).Cost(),
	}
}

func after(days int) domain.Requirements {
	return domain.Requirements{AccountAge: pAge(time.Duration(days) * pDay)}
}

func graph(routes ...domain.Route) map[string]*domain.RouteNode {
	g := map[string]*domain.RouteNode{}
	node := func(name string) *domain.RouteNode {
		n, ok := g[name]
		if !ok {
			n = &domain.RouteNode{Name: name, Routes: []*domain.Route{}}
			g[name] = n
		}
		return n
	}
	for _, r := range routes {
		node(r.To)
		n := node(r.From)
		n.Routes = append(n.Routes, &r)
	}
	return g
}

// routeTo plans on g from snaps with filter and returns the route to dest.
func routeTo(g map[string]*domain.RouteNode, snaps map[string]domain.Snapshot, filter domain.RouteFilter, dest string) (domain.FullRoute, error) {
	p := NewRoutePlanner(g, snaps, filter)
	search, err := p.GetShortestPath()
	if err != nil {
		return domain.FullRoute{}, err
	}
	return p.GetRouteTo(search, dest)
}

func pathOf(fr domain.FullRoute) string {
	if len(fr.Routes) == 0 {
		return ""
	}
	parts := []string{fr.Routes[0].From}
	for _, r := range fr.Routes {
		parts = append(parts, r.To)
	}
	return strings.Join(parts, " > ")
}

// plan finds the route several times, since the planner walks maps and the answer must
// not depend on their order. Each run gets a fresh graph.
func plan(t *testing.T, build func() map[string]*domain.RouteNode, snaps map[string]domain.Snapshot, dest string) domain.FullRoute {
	t.Helper()
	var first domain.FullRoute
	for i := range 20 {
		fr, err := routeTo(build(), snaps, domain.RouteFilter{}, dest)
		if err != nil {
			t.Fatalf("GetRouteTo(%q): %v", dest, err)
		}
		assertPathShape(t, fr, snaps, dest)
		if i == 0 {
			first = fr
			continue
		}
		if pathOf(fr) != pathOf(first) || !sameHours(fr.TotalCost, first.TotalCost) {
			t.Fatalf("run %d gave %s (%vh), run 0 gave %s (%vh); want the same every time",
				i, pathOf(fr), fr.TotalCost, pathOf(first), first.TotalCost)
		}
	}
	return first
}

// assertPathShape checks every route is a connected path from a tracker the user is in
// to the destination, passing through no other tracker the user is in.
func assertPathShape(t *testing.T, fr domain.FullRoute, snaps map[string]domain.Snapshot, dest string) {
	t.Helper()
	if len(fr.Routes) == 0 {
		t.Fatalf("route to %s has no hops", dest)
	}
	if _, ok := snaps[fr.Routes[0].From]; !ok {
		t.Errorf("path %s starts at %s, which the user isn't in", pathOf(fr), fr.Routes[0].From)
	}
	for i := 1; i < len(fr.Routes); i++ {
		if fr.Routes[i].From != fr.Routes[i-1].To {
			t.Errorf("path %s is broken between hop %d and %d", pathOf(fr), i-1, i)
		}
		if _, ok := snaps[fr.Routes[i].From]; ok {
			t.Errorf("path %s goes through %s, which the user is already in; it should start there", pathOf(fr), fr.Routes[i].From)
		}
	}
	if last := fr.Routes[len(fr.Routes)-1].To; last != dest {
		t.Errorf("path %s ends at %s, want %s", pathOf(fr), last, dest)
	}
}

func sameHours(a, b float64) bool { return math.Abs(a-b) < 1 }

func assertTotal(t *testing.T, fr domain.FullRoute, wantDays int) {
	t.Helper()
	want := (time.Duration(wantDays) * pDay).Hours()
	if !sameHours(fr.TotalCost, want) {
		t.Errorf("path %s total cost = %vh (%.1f days), want %vh (%d days)",
			pathOf(fr), fr.TotalCost, fr.TotalCost/24, want, wantDays)
	}
}

func assertPath(t *testing.T, fr domain.FullRoute, want string) {
	t.Helper()
	if got := pathOf(fr); got != want {
		t.Errorf("path = %s, want %s", got, want)
	}
}

// --- one hop ---

func TestPlannerDirectRouteCostsWhatIsLeft(t *testing.T) {
	snaps := members(member("A", 30, "", nil))
	fr := plan(t, func() map[string]*domain.RouteNode { return graph(route("A", "B", after(90), nil)) }, snaps, "B")
	assertPath(t, fr, "A > B")
	assertTotal(t, fr, 60)
}

func TestPlannerDirectRouteAlreadyMet(t *testing.T) {
	snaps := members(member("A", 400, "", nil))
	fr := plan(t, func() map[string]*domain.RouteNode { return graph(route("A", "B", after(365), nil)) }, snaps, "B")
	assertPath(t, fr, "A > B")
	assertTotal(t, fr, 0)
}

func TestPlannerDirectRouteNoRequirements(t *testing.T) {
	snaps := members(member("A", 1, "", nil))
	fr := plan(t, func() map[string]*domain.RouteNode { return graph(route("A", "B", domain.Requirements{}, nil)) }, snaps, "B")
	assertTotal(t, fr, 0)
}

// The class a route needs is part of the first hop: held, it costs nothing; not held, it
// costs what is left of the cheapest class.
func TestPlannerFirstHopClass(t *testing.T) {
	build := func() map[string]*domain.RouteNode {
		return graph(route("LST", "Aither", domain.Requirements{}, whaleOrSailboat()))
	}
	t.Run("class held", func(t *testing.T) {
		fr := plan(t, build, members(member("LST", 30, "Ship", lstGroups())), "Aither")
		assertTotal(t, fr, 0)
	})
	t.Run("class not held", func(t *testing.T) {
		// Whale needs 120 days (90 left), Sailboat 180 (150 left).
		fr := plan(t, build, members(member("LST", 30, "Dolphin", lstGroups())), "Aither")
		assertTotal(t, fr, 90)
	})
	t.Run("class longer than the route", func(t *testing.T) {
		b := func() map[string]*domain.RouteNode {
			return graph(route("LST", "Aither", after(30), whaleOrSailboat()))
		}
		fr := plan(t, b, members(member("LST", 30, "Dolphin", lstGroups())), "Aither")
		assertTotal(t, fr, 90)
	})
}

// The reason for the feature: the same destination is cheaper through the tracker the
// user has the head start on, whichever that is.
func TestPlannerPrefersTheHeadStart(t *testing.T) {
	redGroups := []domain.UserGroup{
		pGroup("Power User", 1, "", after(14), inviteUnlock),
	}
	puOnly := redGroups
	shipOrLeviathan := []domain.UserGroup{lstGroups()[3], lstGroups()[6]}
	build := func() map[string]*domain.RouteNode {
		return graph(
			route("LST", "Aither", after(365), shipOrLeviathan),
			route("Redacted", "Aither", after(180), puOnly),
		)
	}

	t.Run("long-standing LST member", func(t *testing.T) {
		snaps := members(
			member("LST", 400, "Ship", lstGroups()),
			member("Redacted", 30, "Power User", redGroups),
		)
		fr := plan(t, build, snaps, "Aither")
		assertPath(t, fr, "LST > Aither")
		assertTotal(t, fr, 0)
	})
	t.Run("long-standing Redacted member", func(t *testing.T) {
		snaps := members(
			member("LST", 30, "Crab", lstGroups()),
			member("Redacted", 400, "Power User", redGroups),
		)
		fr := plan(t, build, snaps, "Aither")
		assertPath(t, fr, "Redacted > Aither")
		assertTotal(t, fr, 0)
	})
	t.Run("both partway", func(t *testing.T) {
		// LST: 365 - 300 = 65 days left, Ship held. Redacted: 180 - 100 = 80 days left.
		snaps := members(
			member("LST", 300, "Ship", lstGroups()),
			member("Redacted", 100, "Power User", redGroups),
		)
		fr := plan(t, build, snaps, "Aither")
		assertPath(t, fr, "LST > Aither")
		assertTotal(t, fr, 65)
	})
}

// --- several hops ---

func TestPlannerTwoHops(t *testing.T) {
	snaps := members(member("A", 400, "", nil))
	fr := plan(t, func() map[string]*domain.RouteNode {
		return graph(route("A", "B", after(90), nil), route("B", "C", after(180), nil))
	}, snaps, "C")
	assertPath(t, fr, "A > B > C")
	assertTotal(t, fr, 180)
}

func TestPlannerAddsEveryHop(t *testing.T) {
	snaps := members(member("A", 30, "", nil))
	fr := plan(t, func() map[string]*domain.RouteNode {
		return graph(
			route("A", "B", after(90), nil),  // 60 left
			route("B", "C", after(180), nil), // full 180
			route("C", "D", after(30), nil),  // full 30
		)
	}, snaps, "D")
	assertPath(t, fr, "A > B > C > D")
	assertTotal(t, fr, 270)
}

// Time on the user's own tracker doesn't count on a tracker they'd be joining.
func TestPlannerLaterHopsStartFromANewAccount(t *testing.T) {
	snaps := members(member("A", 1000, "", nil))
	fr := plan(t, func() map[string]*domain.RouteNode {
		return graph(route("A", "B", domain.Requirements{}, nil), route("B", "C", after(365), nil))
	}, snaps, "C")
	assertTotal(t, fr, 365)
}

// A later hop needs its class too, at that class's full requirements.
func TestPlannerLaterHopIncludesClass(t *testing.T) {
	prometheus := []domain.UserGroup{{Name: "Prometheus", Requirements: after(240)}}
	snaps := members(member("A", 400, "", nil))
	fr := plan(t, func() map[string]*domain.RouteNode {
		return graph(route("A", "B", domain.Requirements{}, nil), route("B", "C", after(30), prometheus))
	}, snaps, "C")
	assertTotal(t, fr, 240)
}

func TestPlannerCheaperTwoHopsBeatDirect(t *testing.T) {
	snaps := members(member("A", 0, "", nil))
	fr := plan(t, func() map[string]*domain.RouteNode {
		return graph(
			route("A", "C", after(730), nil),
			route("A", "B", domain.Requirements{}, nil),
			route("B", "C", after(90), nil),
		)
	}, snaps, "C")
	assertPath(t, fr, "A > B > C")
	assertTotal(t, fr, 90)
}

func TestPlannerCheaperDirectBeatsTwoHops(t *testing.T) {
	snaps := members(member("A", 0, "", nil))
	fr := plan(t, func() map[string]*domain.RouteNode {
		return graph(
			route("A", "C", after(100), nil),
			route("A", "B", domain.Requirements{}, nil),
			route("B", "C", after(200), nil),
		)
	}, snaps, "C")
	assertPath(t, fr, "A > C")
	assertTotal(t, fr, 100)
}

// A tracker the user is already in is a starting point, never a hop to pay for again.
func TestPlannerStartsFromTheNearestMembership(t *testing.T) {
	snaps := members(member("A", 400, "", nil), member("B", 400, "", nil))
	fr := plan(t, func() map[string]*domain.RouteNode {
		return graph(route("A", "B", domain.Requirements{}, nil), route("B", "C", after(365), nil))
	}, snaps, "C")
	assertPath(t, fr, "B > C")
	assertTotal(t, fr, 0)
}

// A first hop carries the user's progress on it, so the response can explain the cost;
// later hops are trackers the user isn't in, so they have none.
func TestPlannerProgressOnlyOnFirstHop(t *testing.T) {
	snaps := members(member("A", 30, "", nil))
	fr := plan(t, func() map[string]*domain.RouteNode {
		return graph(route("A", "B", after(90), nil), route("B", "C", after(30), nil))
	}, snaps, "C")
	if len(fr.Routes) != 2 {
		t.Fatalf("path %s, want two hops", pathOf(fr))
	}
	first := fr.Routes[0].Progress
	if first == nil {
		t.Fatalf("first hop has no progress")
	}
	if first.Progress.IsMet {
		t.Errorf("first hop progress met after 30 of 90 days, want not met")
	}
	if first.Progress.Remaining.AccountAge == nil {
		t.Errorf("first hop progress has no remaining account age")
	}
	if fr.Routes[1].Progress != nil {
		t.Errorf("second hop has progress %+v, want none", fr.Routes[1].Progress)
	}
}

// --- awkward graphs ---

func TestPlannerCycles(t *testing.T) {
	snaps := members(member("A", 0, "", nil))
	done := make(chan domain.FullRoute, 1)
	go func() {
		fr, err := routeTo(graph(
			route("A", "B", after(10), nil),
			route("B", "A", after(10), nil),
			route("B", "C", after(10), nil),
			route("C", "B", after(10), nil),
			route("C", "A", after(10), nil),
		), snaps, domain.RouteFilter{}, "C")
		if err != nil {
			t.Errorf("GetRouteTo: %v", err)
		}
		done <- fr
	}()
	select {
	case fr := <-done:
		assertPath(t, fr, "A > B > C")
		assertTotal(t, fr, 20)
	case <-time.After(2 * time.Second):
		t.Fatal("GetRouteTo did not finish on a graph with cycles")
	}
}

// A tracker the user is in that has no routes out is simply not a starting point.
func TestPlannerMembershipWithNoRoutes(t *testing.T) {
	snaps := members(member("Lonely", 400, "", nil), member("A", 30, "", nil))
	fr := plan(t, func() map[string]*domain.RouteNode { return graph(route("A", "B", after(90), nil)) }, snaps, "B")
	assertPath(t, fr, "A > B")
	assertTotal(t, fr, 60)
}

func TestPlannerNoRoute(t *testing.T) {
	build := func() map[string]*domain.RouteNode {
		return graph(route("A", "B", after(10), nil), route("C", "D", after(10), nil))
	}
	cases := []struct {
		name  string
		snaps map[string]domain.Snapshot
		dest  string
	}{
		{"destination can't be reached", members(member("A", 10, "", nil)), "D"},
		{"destination isn't a tracker", members(member("A", 10, "", nil)), "Nowhere"},
		{"user isn't in any tracker", members(), "B"},
		{"user's tracker isn't in the graph", members(member("Elsewhere", 10, "", nil)), "B"},
		{"routes only lead to the destination's source", members(member("B", 10, "", nil)), "A"},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			fr, err := routeTo(build(), tc.snaps, domain.RouteFilter{}, tc.dest)
			if !errors.Is(err, domain.ErrNoRoute) {
				t.Errorf("GetRouteTo(%q) = %s, %v; want ErrNoRoute", tc.dest, pathOf(fr), err)
			}
		})
	}
}

// The graph is built once and shared by every request. Planning must not change it, or
// the next request sees costs and progress left over from this one.
func TestPlannerDoesNotChangeTheGraph(t *testing.T) {
	g := graph(route("A", "B", after(90), nil), route("B", "C", after(180), nil), route("C", "D", after(30), nil))
	snaps := members(member("A", 30, "", nil))

	first, err := routeTo(g, snaps, domain.RouteFilter{}, "D")
	if err != nil {
		t.Fatalf("first GetRouteTo: %v", err)
	}
	second, err := routeTo(g, snaps, domain.RouteFilter{}, "D")
	if err != nil {
		t.Fatalf("second GetRouteTo: %v", err)
	}
	if !sameHours(first.TotalCost, second.TotalCost) {
		t.Errorf("total cost changed between requests: %vh then %vh", first.TotalCost, second.TotalCost)
	}

	want := map[string]float64{"A": (90 * pDay).Hours(), "B": (180 * pDay).Hours(), "C": (30 * pDay).Hours()}
	for from, cost := range want {
		r := g[from].Routes[0]
		if !sameHours(r.Cost, cost) {
			t.Errorf("graph route %s > %s cost = %vh after planning, want %vh", r.From, r.To, r.Cost, cost)
		}
		if r.Progress != nil {
			t.Errorf("graph route %s > %s has progress after planning, want none", r.From, r.To)
		}
	}
}

// --- filters ---
//
// Filters apply inside the search, so a slightly worse route that passes the filter is
// still found when the best one doesn't.

func uploadOf(tib int64) domain.Requirements {
	b := units.ByteSize(tib << 40)
	return domain.Requirements{Upload: &b}
}

func exclude(keys ...string) domain.RouteFilter { return domain.RouteFilter{ExcludeMetrics: keys} }

func TestPlannerExcludeFirstHop(t *testing.T) {
	t.Run("route needing an excluded metric is skipped", func(t *testing.T) {
		// lstPoint has 2000 bytes uploaded, so 1 TiB is still needed.
		_, err := routeTo(graph(route("A", "B", uploadOf(1), nil)), members(member("A", 10, "", nil)), exclude("upload"), "B")
		if !errors.Is(err, domain.ErrNoRoute) {
			t.Errorf("err = %v, want ErrNoRoute", err)
		}
	})
	t.Run("excluded metric already met is no obstacle", func(t *testing.T) {
		// 20 uploads already meets 5; only what is left counts on a first hop.
		fr, err := routeTo(graph(route("A", "B", domain.Requirements{Uploads: new(5)}, nil)), members(member("A", 10, "", nil)), exclude("uploads"), "B")
		if err != nil {
			t.Fatalf("routeTo: %v", err)
		}
		assertPath(t, fr, "A > B")
	})
	t.Run("a worse route without the metric is found", func(t *testing.T) {
		g := graph(
			route("A", "C", uploadOf(1), nil),
			route("A", "B", domain.Requirements{}, nil),
			route("B", "C", after(90), nil),
		)
		fr, err := routeTo(g, members(member("A", 10, "", nil)), exclude("upload"), "C")
		if err != nil {
			t.Fatalf("routeTo: %v", err)
		}
		assertPath(t, fr, "A > B > C")
	})
	t.Run("route with an alternative avoiding the metric is kept", func(t *testing.T) {
		tib := units.ByteSize(1 << 40)
		either := domain.Requirements{AnyOf: []domain.Requirements{{Upload: &tib}, {Seedsize: &tib}}}
		fr, err := routeTo(graph(route("A", "B", either, nil)), members(member("A", 10, "", nil)), exclude("upload"), "B")
		if err != nil {
			t.Fatalf("routeTo: %v, want the route kept (seedsize avoids upload)", err)
		}
		assertPath(t, fr, "A > B")
	})
	t.Run("unrelated metric excluded", func(t *testing.T) {
		fr, err := routeTo(graph(route("A", "B", after(30), nil)), members(member("A", 10, "", nil)), exclude("upload", "seedsize"), "B")
		if err != nil {
			t.Fatalf("routeTo: %v", err)
		}
		assertTotal(t, fr, 20)
	})
}

// On a first hop the class the route needs is part of what is left, just as it is part
// of the cost: a class the user still has to earn can need an excluded metric too.
func TestPlannerExcludeFirstHopClass(t *testing.T) {
	groups := []domain.UserGroup{
		pGroup("User", 0, "", domain.Requirements{}, nil),
		pGroup("Power User", 1, "", uploadOf(1), nil),
		pGroup("Elite", 2, "", domain.Requirements{Uploads: new(5)}, nil),
	}
	byName := func(names ...string) []domain.UserGroup {
		var out []domain.UserGroup
		for _, g := range groups {
			if slices.Contains(names, g.Name) {
				out = append(out, g)
			}
		}
		return out
	}

	t.Run("class not held that needs the metric is skipped", func(t *testing.T) {
		g := graph(route("A", "B", domain.Requirements{}, byName("Power User")))
		_, err := routeTo(g, members(member("A", 10, "User", groups)), exclude("upload"), "B")
		if !errors.Is(err, domain.ErrNoRoute) {
			t.Errorf("err = %v, want ErrNoRoute (Power User still needs 1 TiB upload)", err)
		}
	})
	t.Run("a worse route without the metric is found", func(t *testing.T) {
		g := graph(
			route("A", "C", domain.Requirements{}, byName("Power User")),
			route("A", "B", domain.Requirements{}, nil),
			route("B", "C", after(90), nil),
		)
		fr, err := routeTo(g, members(member("A", 10, "User", groups)), exclude("upload"), "C")
		if err != nil {
			t.Fatalf("routeTo: %v", err)
		}
		assertPath(t, fr, "A > B > C")
	})
	t.Run("class held is no obstacle", func(t *testing.T) {
		g := graph(route("A", "B", domain.Requirements{}, byName("Power User")))
		fr, err := routeTo(g, members(member("A", 10, "Power User", groups)), exclude("upload"), "B")
		if err != nil {
			t.Fatalf("routeTo: %v, want the route kept (Power User held)", err)
		}
		assertPath(t, fr, "A > B")
	})
	t.Run("class requirement already met is no obstacle", func(t *testing.T) {
		// 20 uploads already meets Elite's 5, so only the class itself is left.
		g := graph(route("A", "B", domain.Requirements{}, byName("Elite")))
		fr, err := routeTo(g, members(member("A", 10, "User", groups)), exclude("uploads"), "B")
		if err != nil {
			t.Fatalf("routeTo: %v, want the route kept (Elite's uploads already met)", err)
		}
		assertPath(t, fr, "A > B")
	})
	t.Run("another class avoiding the metric keeps the route", func(t *testing.T) {
		g := graph(route("A", "B", domain.Requirements{}, byName("Power User", "Elite")))
		fr, err := routeTo(g, members(member("A", 10, "User", groups)), exclude("upload"), "B")
		if err != nil {
			t.Fatalf("routeTo: %v, want the route kept (Elite avoids upload)", err)
		}
		assertPath(t, fr, "A > B")
	})
}

func TestPlannerExcludeLaterHop(t *testing.T) {
	t.Run("later hop needing an excluded metric is skipped", func(t *testing.T) {
		g := graph(
			route("A", "B", domain.Requirements{}, nil),
			route("B", "D", uploadOf(1), nil),
			route("A", "C", domain.Requirements{}, nil),
			route("C", "D", after(200), nil),
		)
		fr, err := routeTo(g, members(member("A", 10, "", nil)), exclude("upload"), "D")
		if err != nil {
			t.Fatalf("routeTo: %v", err)
		}
		assertPath(t, fr, "A > C > D")
	})
	t.Run("later hop whose class needs the metric is skipped", func(t *testing.T) {
		// On a tracker the user would be joining, the class's full requirements apply too.
		poweruser := []domain.UserGroup{{Name: "Power User", Requirements: domain.Requirements{Uploads: new(10)}}}
		g := graph(
			route("A", "B", domain.Requirements{}, nil),
			route("B", "C", domain.Requirements{}, poweruser),
		)
		_, err := routeTo(g, members(member("A", 10, "", nil)), exclude("uploads"), "C")
		if !errors.Is(err, domain.ErrNoRoute) {
			t.Errorf("err = %v, want ErrNoRoute (Power User needs uploads)", err)
		}
	})
}

// exclude=manual drops routes that can't be met without something checked by hand. The
// app can't check manual items, so on a first hop one is never met, and it still counts
// as needed, under the same any-of/all-of rules as every other metric.
func TestPlannerExcludeManual(t *testing.T) {
	manual := func(item string) domain.Requirements {
		return domain.Requirements{Custom: map[string]any{"manual:" + item: true}}
	}
	tib := units.ByteSize(1 << 40)
	manualOrUpload := domain.Requirements{AnyOf: []domain.Requirements{manual("3 profile links"), {Upload: &tib}}}

	t.Run("first hop with a manual item is skipped", func(t *testing.T) {
		_, err := routeTo(graph(route("A", "B", manual("3 profile links"), nil)), members(member("A", 10, "", nil)), exclude("manual"), "B")
		if !errors.Is(err, domain.ErrNoRoute) {
			t.Errorf("err = %v, want ErrNoRoute", err)
		}
	})
	t.Run("first hop with a manual item beside other requirements is skipped", func(t *testing.T) {
		req := domain.Requirements{AllOf: []domain.Requirements{after(30), manual("3 profile links")}}
		_, err := routeTo(graph(route("A", "B", req, nil)), members(member("A", 10, "", nil)), exclude("manual"), "B")
		if !errors.Is(err, domain.ErrNoRoute) {
			t.Errorf("err = %v, want ErrNoRoute", err)
		}
	})
	t.Run("first hop with an alternative avoiding the manual item is kept", func(t *testing.T) {
		fr, err := routeTo(graph(route("A", "B", manualOrUpload, nil)), members(member("A", 10, "", nil)), exclude("manual"), "B")
		if err != nil {
			t.Fatalf("routeTo: %v, want the route kept (upload avoids the manual item)", err)
		}
		assertPath(t, fr, "A > B")
	})
	t.Run("first hop whose class not held needs a manual item is skipped", func(t *testing.T) {
		groups := []domain.UserGroup{
			pGroup("User", 0, "", domain.Requirements{}, nil),
			pGroup("Power User", 1, "", manual("active on irc"), nil),
		}
		g := graph(route("A", "B", domain.Requirements{}, groups[1:]))
		_, err := routeTo(g, members(member("A", 10, "User", groups)), exclude("manual"), "B")
		if !errors.Is(err, domain.ErrNoRoute) {
			t.Errorf("err = %v, want ErrNoRoute (Power User needs a manual item)", err)
		}
	})
	t.Run("a worse route without a manual item is found", func(t *testing.T) {
		g := graph(
			route("A", "C", manual("3 profile links"), nil),
			route("A", "B", domain.Requirements{}, nil),
			route("B", "C", after(90), nil),
		)
		fr, err := routeTo(g, members(member("A", 10, "", nil)), exclude("manual"), "C")
		if err != nil {
			t.Fatalf("routeTo: %v", err)
		}
		assertPath(t, fr, "A > B > C")
	})
	t.Run("later hop with a manual item is skipped", func(t *testing.T) {
		g := graph(
			route("A", "B", domain.Requirements{}, nil),
			route("B", "D", manual("3 profile links"), nil),
			route("A", "C", domain.Requirements{}, nil),
			route("C", "D", after(200), nil),
		)
		fr, err := routeTo(g, members(member("A", 10, "", nil)), exclude("manual"), "D")
		if err != nil {
			t.Fatalf("routeTo: %v", err)
		}
		assertPath(t, fr, "A > C > D")
	})
	t.Run("later hop with an alternative avoiding the manual item is kept", func(t *testing.T) {
		g := graph(route("A", "B", domain.Requirements{}, nil), route("B", "C", manualOrUpload, nil))
		fr, err := routeTo(g, members(member("A", 10, "", nil)), exclude("manual"), "C")
		if err != nil {
			t.Fatalf("routeTo: %v, want the route kept (upload avoids the manual item)", err)
		}
		assertPath(t, fr, "A > B > C")
	})
	t.Run("later hop whose class needs a manual item is skipped", func(t *testing.T) {
		poweruser := []domain.UserGroup{{Name: "Power User", Requirements: manual("active on irc")}}
		g := graph(route("A", "B", domain.Requirements{}, nil), route("B", "C", domain.Requirements{}, poweruser))
		_, err := routeTo(g, members(member("A", 10, "", nil)), exclude("manual"), "C")
		if !errors.Is(err, domain.ErrNoRoute) {
			t.Errorf("err = %v, want ErrNoRoute (Power User needs a manual item)", err)
		}
	})
	t.Run("routes without manual items are untouched", func(t *testing.T) {
		fr, err := routeTo(graph(route("A", "B", after(30), nil)), members(member("A", 10, "", nil)), exclude("manual"), "B")
		if err != nil {
			t.Fatalf("routeTo: %v", err)
		}
		assertTotal(t, fr, 20)
	})
}

func TestPlannerAvoidTrackers(t *testing.T) {
	build := func() map[string]*domain.RouteNode {
		return graph(
			route("A", "B", domain.Requirements{}, nil),
			route("B", "D", after(10), nil),
			route("A", "C", domain.Requirements{}, nil),
			route("C", "D", after(300), nil),
		)
	}
	snaps := members(member("A", 10, "", nil))

	t.Run("avoided tracker isn't used as a hop", func(t *testing.T) {
		fr, err := routeTo(build(), snaps, domain.RouteFilter{AvoidTrackers: []string{"B"}}, "D")
		if err != nil {
			t.Fatalf("routeTo: %v", err)
		}
		assertPath(t, fr, "A > C > D")
	})
	t.Run("avoided tracker can still be the destination", func(t *testing.T) {
		fr, err := routeTo(build(), snaps, domain.RouteFilter{AvoidTrackers: []string{"B"}}, "B")
		if err != nil {
			t.Fatalf("routeTo: %v", err)
		}
		assertPath(t, fr, "A > B")
	})
	t.Run("avoiding every way through", func(t *testing.T) {
		_, err := routeTo(build(), snaps, domain.RouteFilter{AvoidTrackers: []string{"B", "C"}}, "D")
		if !errors.Is(err, domain.ErrNoRoute) {
			t.Errorf("err = %v, want ErrNoRoute", err)
		}
	})
	t.Run("avoiding a tracker not in the graph changes nothing", func(t *testing.T) {
		fr, err := routeTo(build(), snaps, domain.RouteFilter{AvoidTrackers: []string{"Nowhere"}}, "D")
		if err != nil {
			t.Fatalf("routeTo: %v", err)
		}
		assertPath(t, fr, "A > B > D")
	})

	t.Run("avoided tracker the user is in isn't a starting point", func(t *testing.T) {
		both := members(member("A", 10, "", nil), member("C", 10, "", nil))
		fr, err := routeTo(build(), both, domain.RouteFilter{AvoidTrackers: []string{"A"}}, "D")
		if err != nil {
			t.Fatalf("routeTo: %v", err)
		}
		assertPath(t, fr, "C > D")
	})
}

// avoid holds names as the pathways dataset spells them, which is the key a snapshot is
// filed under, so avoiding a member tracker drops it as a starting point.
func TestPlannerAvoidTrackersUsesDatasetName(t *testing.T) {
	build := func() map[string]*domain.RouteNode {
		return graph(
			route("seedpool", "D", after(10), nil),
			route("Other", "D", after(300), nil),
		)
	}
	snaps := map[string]domain.Snapshot{
		"seedpool": member("seedpool", 0, "", nil),
		"Other":    member("Other", 0, "", nil),
	}

	t.Run("not avoided", func(t *testing.T) {
		fr, err := routeTo(build(), snaps, domain.RouteFilter{}, "D")
		if err != nil {
			t.Fatalf("routeTo: %v", err)
		}
		assertPath(t, fr, "seedpool > D")
	})
	t.Run("avoided by its dataset name", func(t *testing.T) {
		fr, err := routeTo(build(), snaps, domain.RouteFilter{AvoidTrackers: []string{"seedpool"}}, "D")
		if err != nil {
			t.Fatalf("routeTo: %v", err)
		}
		assertPath(t, fr, "Other > D")
	})
	t.Run("initial graph has no hops out of it", func(t *testing.T) {
		p := NewRoutePlanner(build(), snaps, domain.RouteFilter{AvoidTrackers: []string{"seedpool"}})
		for to, hop := range p.GetInitialGraph().prev {
			if hop.From == "seedpool" {
				t.Errorf("hop seedpool > %s in the initial graph, want seedpool avoided", to)
			}
		}
	})
}

// With invite_forums_only, only trackers where the user can reach the invite forums are
// starting points. A class at or above the lowest invite-forum class on its track counts,
// whether or not its definition lists the unlock again.
func TestPlannerInviteForumsOnly(t *testing.T) {
	groups := []domain.UserGroup{
		pGroup("User", 0, "", domain.Requirements{}, nil),
		pGroup("Power User", 1, "", domain.Requirements{}, inviteUnlock),
		pGroup("Elite", 2, "", domain.Requirements{}, nil),
	}
	only := domain.RouteFilter{InviteForumsOnly: new(true)}
	build := func() map[string]*domain.RouteNode {
		return graph(route("A", "D", after(10), nil), route("B", "D", after(300), nil))
	}

	cases := []struct {
		name     string
		aGroup   string
		wantPath string
	}{
		{"class with the unlock", "Power User", "A > D"},
		{"class below the unlock", "User", "B > D"},
		{"no class known", "", "B > D"},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			snaps := members(member("A", 0, tc.aGroup, groups), member("B", 0, "Power User", groups))
			fr, err := routeTo(build(), snaps, only, "D")
			if err != nil {
				t.Fatalf("routeTo: %v", err)
			}
			assertPath(t, fr, tc.wantPath)
		})
	}

	t.Run("off by default", func(t *testing.T) {
		snaps := members(member("A", 0, "User", groups))
		fr, err := routeTo(build(), snaps, domain.RouteFilter{}, "D")
		if err != nil {
			t.Fatalf("routeTo: %v", err)
		}
		assertPath(t, fr, "A > D")
	})
	t.Run("explicitly false", func(t *testing.T) {
		snaps := members(member("A", 0, "User", groups))
		fr, err := routeTo(build(), snaps, domain.RouteFilter{InviteForumsOnly: new(false)}, "D")
		if err != nil {
			t.Fatalf("routeTo: %v", err)
		}
		assertPath(t, fr, "A > D")
	})
}

// A tracker with no custom metrics may come back with a nil map. Routes with a manual
// item must still be evaluated (as not met), not dropped with an error.
func TestRouteProgressionNilCustomMetrics(t *testing.T) {
	snap := lstSnapshot(100, "Whale", lstPoint())
	snap.CustomMetrics = nil
	manual := domain.Requirements{Custom: map[string]any{"manual:3 profile links": true}}
	rp, err := GetRouteProgression(snap, domain.Route{Invite: domain.Invite{Metrics: manual}})
	if err != nil {
		t.Fatalf("GetRouteProgression: %v, want no error", err)
	}
	if rp.Progress.IsMet {
		t.Errorf("route with a manual item met, want not met")
	}
	if !slices.Contains(rp.Progress.FailedToCheck, "custom.manual:3 profile links") {
		t.Errorf("failed_to_check = %v, want the manual item", rp.Progress.FailedToCheck)
	}
}

// A route can be used once its own requirements are met and at least one of the classes
// it needs (alternatives, one per track) is held. A route that needs no class has nothing
// to hold, so only its own requirements count.
func TestRouteProgressionIsMet(t *testing.T) {
	ninetyDays := domain.Invite{Metrics: domain.Requirements{AccountAge: pAge(90 * pDay)}}
	cases := []struct {
		name      string
		daysAgo   int
		group     string
		reqGroups []domain.UserGroup
		want      bool
	}{
		{"route met, class held", 365, "Whale", whaleOrSailboat(), true},
		{"route met, class on the other track held", 365, "Ship", whaleOrSailboat(), true},
		{"route met, no class held or met", 365, "Crab", whaleOrSailboat(), false},
		{"route met, no class required", 365, "Crab", nil, true},
		{"route met, empty class list", 365, "Crab", []domain.UserGroup{}, true},
		{"route met, no class required, no class known", 365, "", nil, true},
		{"route not met, no class required", 30, "Crab", nil, false},
		{"route not met, class held", 30, "Whale", whaleOrSailboat(), false},
		{"nothing met", 30, "Crab", whaleOrSailboat(), false},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			snap := lstSnapshot(tc.daysAgo, tc.group, lowRatioPoint())
			rp := routeProgression(t, snap, domain.Route{Invite: ninetyDays, ReqGroups: tc.reqGroups})
			if rp.IsMet != tc.want {
				t.Errorf("IsMet = %v, want %v", rp.IsMet, tc.want)
			}
			if rp.Progress.IsMet != (tc.daysAgo >= 90) {
				t.Errorf("progress.IsMet = %v, want the invite's own progress", rp.Progress.IsMet)
			}
		})
	}
}

// A route is manual only when everything but its manual items is met: its other
// requirements and a class it needs. A route that needs no class isn't held back by one.
func TestRouteProgressionManualOnly(t *testing.T) {
	manual := domain.Requirements{Custom: map[string]any{"manual:3 profile links": true}}
	withManual := func(r domain.Requirements) domain.Invite {
		return domain.Invite{Metrics: domain.Requirements{AllOf: []domain.Requirements{r, manual}}}
	}
	ninetyDays := domain.Requirements{AccountAge: pAge(90 * pDay)}
	cases := []struct {
		name      string
		daysAgo   int
		group     string
		invite    domain.Invite
		reqGroups []domain.UserGroup
		want      bool
	}{
		{"class held", 365, "Whale", domain.Invite{Metrics: manual}, whaleOrSailboat(), true},
		{"no class held or met", 365, "Crab", domain.Invite{Metrics: manual}, whaleOrSailboat(), false},
		{"no class required", 365, "Crab", domain.Invite{Metrics: manual}, nil, true},
		{"empty class list", 365, "Crab", domain.Invite{Metrics: manual}, []domain.UserGroup{}, true},
		{"no class required, metric met beside the manual item", 365, "Crab", withManual(ninetyDays), nil, true},
		{"no class required, metric not met", 30, "Crab", withManual(ninetyDays), nil, false},
		{"no class required, no manual items", 365, "Crab", domain.Invite{Metrics: ninetyDays}, nil, false},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			snap := lstSnapshot(tc.daysAgo, tc.group, lowRatioPoint())
			rp := routeProgression(t, snap, domain.Route{Invite: tc.invite, ReqGroups: tc.reqGroups})
			if rp.IsOnlyManual != tc.want {
				t.Errorf("IsOnlyManual = %v, want %v", rp.IsOnlyManual, tc.want)
			}
			if rp.IsOnlyManual && rp.IsMet {
				t.Errorf("IsMet = true on a manual-only route, want false: the manual items aren't checked")
			}
		})
	}
}
