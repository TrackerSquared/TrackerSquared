package domain

import (
	"math"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/TrackerSquared/TrackerSquared/internal/platform/units"
)

// Route cost is the time, in hours, until every account-age requirement can be met.
// Account ages on one tracker run at the same time, so AllOf takes the longest, AnyOf
// takes the shortest alternative, and requirements that aren't about time cost nothing.

const day = 24 * time.Hour

func age(d time.Duration) *units.Duration { return new(units.GetDuration(d)) }
func hours(d time.Duration) float64       { return d.Hours() }

func assertCost(t *testing.T, name string, got float64, want time.Duration) {
	t.Helper()
	if math.Abs(got-hours(want)) > 1e-9 {
		t.Errorf("%s: cost = %vh, want %vh", name, got, hours(want))
	}
}

func TestCost(t *testing.T) {
	tib := units.ByteSize(1 << 40)
	cases := []struct {
		name string
		req  Requirements
		want time.Duration
	}{
		{"no requirements", Requirements{}, 0},
		{"account age", Requirements{AccountAge: age(180 * day)}, 180 * day},
		{"requirements that aren't time cost nothing", Requirements{Upload: &tib, Ratio: new(1.0), Uploads: new(5)}, 0},
		{"account age alongside other requirements", Requirements{AccountAge: age(90 * day), Upload: &tib}, 90 * day},

		{"all of takes the longest", Requirements{AllOf: []Requirements{
			{AccountAge: age(90 * day)}, {AccountAge: age(240 * day)}, {AccountAge: age(30 * day)},
		}}, 240 * day},
		{"own age longer than all of", Requirements{AccountAge: age(365 * day), AllOf: []Requirements{
			{AccountAge: age(90 * day)},
		}}, 365 * day},
		{"own age shorter than all of", Requirements{AccountAge: age(180 * day), AllOf: []Requirements{
			{AccountAge: age(240 * day)},
		}}, 240 * day},

		{"any of takes the shortest", Requirements{AnyOf: []Requirements{
			{AccountAge: age(270 * day)}, {AccountAge: age(180 * day), Uploads: new(10)},
		}}, 180 * day},
		{"any of with an alternative that isn't time is free", Requirements{AnyOf: []Requirements{
			{AccountAge: age(270 * day)}, {Upload: &tib},
		}}, 0},
		{"own age longer than the cheapest alternative", Requirements{AccountAge: age(180 * day), AnyOf: []Requirements{
			{AccountAge: age(14 * day)}, {AccountAge: age(365 * day)},
		}}, 180 * day},
		{"own age shorter than the cheapest alternative", Requirements{AccountAge: age(30 * day), AnyOf: []Requirements{
			{AccountAge: age(90 * day)}, {AccountAge: age(365 * day)},
		}}, 90 * day},

		{"all of and any of together", Requirements{
			AllOf: []Requirements{{AccountAge: age(60 * day)}},
			AnyOf: []Requirements{{AccountAge: age(120 * day)}, {AccountAge: age(200 * day)}},
		}, 120 * day},
		{"nested any of inside all of", Requirements{AllOf: []Requirements{
			{AccountAge: age(30 * day)},
			{AnyOf: []Requirements{{AccountAge: age(240 * day)}, {AccountAge: age(730 * day)}}},
		}}, 240 * day},
		{"nested all of inside any of", Requirements{AnyOf: []Requirements{
			{AllOf: []Requirements{{AccountAge: age(30 * day)}, {AccountAge: age(400 * day)}}},
			{AccountAge: age(300 * day)},
		}}, 300 * day},
		{"empty all of and any of", Requirements{AccountAge: age(10 * day), AllOf: []Requirements{}, AnyOf: []Requirements{}}, 10 * day},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			got := tc.req.Cost()
			if math.IsInf(got, 0) || math.IsNaN(got) {
				t.Fatalf("cost = %v, want a finite number", got)
			}
			assertCost(t, tc.name, got, tc.want)
		})
	}
}

// Resolve combines a route's own requirements with "be in one of these classes": the
// route and the cheapest class must both be met.
func TestResolveCost(t *testing.T) {
	prometheus := UserGroup{Name: "Prometheus", Requirements: Requirements{AccountAge: age(240 * day)}}
	titan := UserGroup{Name: "Titan", Requirements: Requirements{AccountAge: age(730 * day)}}
	pu := UserGroup{Name: "Power User", Requirements: Requirements{AccountAge: age(14 * day)}}

	cases := []struct {
		name   string
		req    Requirements
		groups []UserGroup
		want   time.Duration
	}{
		{"class longer than the route", Requirements{AccountAge: age(90 * day)}, []UserGroup{prometheus}, 240 * day},
		{"route longer than the class", Requirements{AccountAge: age(365 * day)}, []UserGroup{prometheus}, 365 * day},
		{"cheapest class is used", Requirements{AccountAge: age(30 * day)}, []UserGroup{titan, prometheus}, 240 * day},
		{"class with no time requirement", Requirements{AccountAge: age(180 * day)}, []UserGroup{{Name: "Elite"}}, 180 * day},
		{"no classes leaves the route cost", Requirements{AccountAge: age(180 * day)}, nil, 180 * day},
		{"empty class list leaves the route cost", Requirements{AccountAge: age(180 * day)}, []UserGroup{}, 180 * day},
		{"empty route takes the class cost", Requirements{}, []UserGroup{pu}, 14 * day},
		{"route with alternatives", Requirements{AnyOf: []Requirements{
			{AccountAge: age(270 * day)}, {AccountAge: age(180 * day), Uploads: new(10)},
		}}, []UserGroup{pu}, 180 * day},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			assertCost(t, tc.name, Resolve(tc.req, tc.groups).Cost(), tc.want)
		})
	}
}

// Resolve builds a new requirement; the route's requirements are shared data and must
// not be changed by it.
func TestResolveLeavesInputUnchanged(t *testing.T) {
	req := Requirements{AccountAge: age(90 * day), AllOf: []Requirements{{Uploads: new(5)}}}
	groups := []UserGroup{{Name: "Elite", Requirements: Requirements{AccountAge: age(30 * day)}}}

	Resolve(req, groups)
	Resolve(req, groups)

	if len(req.AllOf) != 1 || len(req.AnyOf) != 0 || req.AccountAge == nil || *req.AccountAge != *age(90 * day) {
		t.Errorf("Resolve changed its input requirements: %+v", req)
	}
	if len(groups) != 1 || *groups[0].Requirements.AccountAge != *age(30 * day) {
		t.Errorf("Resolve changed its input groups: %+v", groups)
	}
}

func TestRequirementsGroups(t *testing.T) {
	cases := []struct {
		name string
		req  Requirements
		want []string
	}{
		{"no class", Requirements{AccountAge: age(day)}, nil},
		{"named class", Requirements{UserGroup: new("Prometheus")}, []string{"Prometheus"}},
		{"either of two classes", Requirements{AnyOf: []Requirements{
			{UserGroup: new("Whale")}, {UserGroup: new("Sailboat")},
		}}, []string{"Sailboat", "Whale"}},
		{"class inside all of", Requirements{AllOf: []Requirements{
			{AccountAge: age(day)}, {UserGroup: new("Elite")},
		}}, []string{"Elite"}},
		{"classes at several levels", Requirements{
			UserGroup: new("Elite"),
			AnyOf:     []Requirements{{AllOf: []Requirements{{UserGroup: new("Torrent Master")}}}},
		}, []string{"Elite", "Torrent Master"}},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			got := tc.req.Groups()
			slices.Sort(got)
			if !slices.Equal(got, tc.want) && (len(got) != 0 || len(tc.want) != 0) {
				t.Errorf("Groups() = %v, want %v", got, tc.want)
			}
		})
	}
}

// A class satisfies a requirement for another class when it is the same tier or higher.
// A requirement without a track accepts any track; one with a track needs that track.
func TestIsGroupEqualOrBetter(t *testing.T) {
	group := func(tier int, track string) UserGroup {
		g := UserGroup{Name: track + strings.Repeat("+", tier), Tier: tier}
		if track != "" {
			g.Track = new(track)
		}
		return g
	}
	cases := []struct {
		name           string
		target, actual UserGroup
		want           bool
	}{
		{"same tier, no tracks", group(2, ""), group(2, ""), true},
		{"higher tier, no tracks", group(2, ""), group(3, ""), true},
		{"lower tier, no tracks", group(2, ""), group(1, ""), false},
		{"untracked target, tracked actual above it", group(2, ""), group(4, "Upload Path"), true},
		{"untracked target, tracked actual below it", group(5, ""), group(4, "Upload Path"), false},
		{"same track, higher tier", group(4, "Upload Path"), group(5, "Upload Path"), true},
		{"same track, same tier", group(4, "Upload Path"), group(4, "Upload Path"), true},
		{"same track, lower tier", group(4, "Upload Path"), group(3, "Upload Path"), false},
		{"different track, higher tier", group(4, "Upload Path"), group(5, "Seedsize Path"), false},
		{"tracked target, untracked actual", group(4, "Upload Path"), group(6, ""), false},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			if got := IsGroupEqualOrBetter(tc.target, tc.actual); got != tc.want {
				t.Errorf("IsGroupEqualOrBetter(target tier %d %v, actual tier %d %v) = %v, want %v",
					tc.target.Tier, tc.target.Track, tc.actual.Tier, tc.actual.Track, got, tc.want)
			}
		})
	}
}

// An empty track means no track, the same as the requirement evaluator treats it.
func TestIsGroupEqualOrBetterEmptyTrackIsNoTrack(t *testing.T) {
	target := UserGroup{Name: "Elite", Tier: 2, Track: new("")}
	actual := UserGroup{Name: "Whale", Tier: 4, Track: new("Upload Path")}
	if !IsGroupEqualOrBetter(target, actual) {
		t.Errorf("target with an empty track should accept a higher tier on any track")
	}
}

func TestGetLowestUnlockPerTrack(t *testing.T) {
	invite := []Unlock{{Type: InviteForumsUnlock}}
	freeleech := []Unlock{{Type: "freeleech"}}
	g := func(name string, tier int, track string, unlocks []Unlock) UserGroup {
		ug := UserGroup{Name: name, Tier: tier, Unlocks: unlocks}
		if track != "" {
			ug.Track = new(track)
		}
		return ug
	}
	names := func(groups []UserGroup) []string {
		out := []string{}
		for _, gr := range groups {
			out = append(out, gr.Name)
		}
		slices.Sort(out)
		return out
	}

	cases := []struct {
		name   string
		groups []UserGroup
		want   []string
	}{
		{"no groups", nil, []string{}},
		{"no group has the unlock", []UserGroup{g("User", 0, "", nil), g("PU", 1, "", freeleech)}, []string{}},
		{"lowest untracked group with the unlock", []UserGroup{
			g("User", 0, "", nil), g("Elite", 3, "", invite), g("PU", 2, "", invite), g("TM", 4, "", invite),
		}, []string{"PU"}},
		{"lowest per track", []UserGroup{
			g("Dolphin", 3, "Upload Path", invite), g("Whale", 4, "Upload Path", invite),
			g("Sailboat", 4, "Seedsize Path", invite), g("Ship", 5, "Seedsize Path", invite),
			g("Lobster", 3, "Seedsize Path", nil),
		}, []string{"Dolphin", "Sailboat"}},
		{"untracked and tracked together", []UserGroup{
			g("Elite", 2, "", invite), g("Whale", 4, "Upload Path", invite),
		}, []string{"Elite", "Whale"}},
		{"other unlocks are ignored", []UserGroup{
			g("PU", 1, "", freeleech), g("Elite", 3, "", invite),
		}, []string{"Elite"}},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			got := names(GetLowestUnlockPerTrack(InviteForumsUnlock, tc.groups))
			if !slices.Equal(got, tc.want) {
				t.Errorf("GetLowestUnlockPerTrack = %v, want %v", got, tc.want)
			}
		})
	}
}

// GroupsRemaining turns each class's remaining requirements into a group, so that a
// class already held (nothing remaining) costs nothing and one still to reach costs
// what is left of it.
func TestRouteProgressionGroupsRemaining(t *testing.T) {
	t.Run("no groups", func(t *testing.T) {
		rp := RouteProgression{}
		if got := rp.GroupsRemaining(); len(got) != 0 {
			t.Errorf("GroupsRemaining() = %+v, want none", got)
		}
	})
	t.Run("held class costs nothing", func(t *testing.T) {
		rp := RouteProgression{GroupProgression: []GroupProgression{{
			UserGroup:   UserGroup{Name: "Ship", Requirements: Requirements{AccountAge: age(365 * day)}},
			Progression: Progression{IsMet: true},
		}}}
		assertCost(t, "held class", Resolve(Requirements{}, rp.GroupsRemaining()).Cost(), 0)
	})
	t.Run("class still to reach costs what is left", func(t *testing.T) {
		rp := RouteProgression{GroupProgression: []GroupProgression{
			{
				UserGroup:   UserGroup{Name: "Leviathan", Requirements: Requirements{AccountAge: age(365 * day)}},
				Progression: Progression{Remaining: Requirements{AccountAge: age(100 * day)}},
			},
			{
				UserGroup:   UserGroup{Name: "Ship", Requirements: Requirements{AccountAge: age(365 * day)}},
				Progression: Progression{Remaining: Requirements{AccountAge: age(40 * day)}},
			},
		}}
		got := rp.GroupsRemaining()
		if len(got) != 2 {
			t.Fatalf("GroupsRemaining() returned %d groups, want 2", len(got))
		}
		assertCost(t, "cheapest remaining class", Resolve(Requirements{}, got).Cost(), 40*day)
	})
}

// Needs says whether a requirement can't be met without the given metric. A metric is
// needed when it is set directly, when any AllOf part needs it, or when every AnyOf
// alternative needs it. If one alternative avoids it, it isn't needed.
func TestRequirementsNeeds(t *testing.T) {
	tib := units.ByteSize(1 << 40)
	set := map[string]Requirements{
		"upload":           {Upload: &tib},
		"download":         {Download: &tib},
		"seedsize":         {Seedsize: &tib},
		"ratio":            {Ratio: new(1.0)},
		"max_ratio":        {MaxRatio: new(0.5)},
		"account_age":      {AccountAge: age(day)},
		"average_seedtime": {AvgSeedtime: age(day)},
		"uploads":          {Uploads: new(5)},
		"bonus_points":     {BonusPoints: new(1000.0)},
		"seeding":          {Seeding: new(5)},
		"snatches":         {Snatched: new(5)},
		"user_group":       {UserGroup: new("Elite")},
		"manual":           {Custom: map[string]any{"manual:3 profile links": true}},
	}

	for key, req := range set {
		t.Run("accepted as a key/"+key, func(t *testing.T) {
			if !IsMetricReqKey(key) {
				t.Errorf("IsMetricReqKey(%q) = false, want true (Needs handles it)", key)
			}
		})
		t.Run("set directly/"+key, func(t *testing.T) {
			if !req.Needs(key) {
				t.Errorf("%+v.Needs(%q) = false, want true", req, key)
			}
		})
		t.Run("not set/"+key, func(t *testing.T) {
			other := Requirements{Ratio: new(1.0)}
			if key == "ratio" {
				other = Requirements{Upload: &tib}
			}
			if other.Needs(key) {
				t.Errorf("%+v.Needs(%q) = true, want false", other, key)
			}
		})
	}

	cases := []struct {
		name string
		req  Requirements
		key  string
		want bool
	}{
		{"empty requirements need nothing", Requirements{}, "upload", false},
		{"all of part needs it", Requirements{AllOf: []Requirements{{Ratio: new(1.0)}, {Upload: &tib}}}, "upload", true},
		{"no all of part needs it", Requirements{AllOf: []Requirements{{Ratio: new(1.0)}}}, "upload", false},
		{"every alternative needs it", Requirements{AnyOf: []Requirements{
			{Upload: &tib}, {Upload: &tib, Uploads: new(5)},
		}}, "upload", true},
		{"one alternative avoids it", Requirements{AnyOf: []Requirements{
			{Upload: &tib}, {Seedsize: &tib},
		}}, "upload", false},
		{"one alternative avoids it, other key", Requirements{AnyOf: []Requirements{
			{Upload: &tib}, {Seedsize: &tib},
		}}, "seedsize", false},
		{"alternatives inside all of", Requirements{AllOf: []Requirements{
			{AnyOf: []Requirements{{Uploads: new(5)}, {Uploads: new(10), Ratio: new(1.0)}}},
		}}, "uploads", true},
		{"all of inside an alternative", Requirements{AnyOf: []Requirements{
			{AllOf: []Requirements{{BonusPoints: new(1.0)}}}, {BonusPoints: new(2.0)},
		}}, "bonus_points", true},
		{"set directly beside alternatives that avoid it", Requirements{Upload: &tib, AnyOf: []Requirements{
			{Seedsize: &tib}, {Ratio: new(1.0)},
		}}, "upload", true},
		{"manual item in all of", Requirements{AllOf: []Requirements{
			{Upload: &tib}, {Custom: map[string]any{"manual:3 profile links": true}},
		}}, "manual", true},
		{"one alternative avoids the manual item", Requirements{AnyOf: []Requirements{
			{Upload: &tib}, {Custom: map[string]any{"manual:3 profile links": true}},
		}}, "manual", false},
		{"every alternative has a manual item", Requirements{AnyOf: []Requirements{
			{Custom: map[string]any{"manual:3 profile links": true}},
			{Custom: map[string]any{"manual:active on irc": true}},
		}}, "manual", true},
		// Manual items are custom keys with the "manual:" prefix; other custom metrics aren't.
		{"custom metric that isn't manual", Requirements{Custom: map[string]any{"forum_posts": "10"}}, "manual", false},
		{"custom metric whose name starts with manual", Requirements{Custom: map[string]any{"manual_reviews": "10"}}, "manual", false},
		{"empty custom map", Requirements{Custom: map[string]any{}}, "manual", false},
		{"unknown key", Requirements{Upload: &tib}, "not_a_metric", false},
		{"unknown key on empty requirements", Requirements{}, "not_a_metric", false},
	}
	for _, key := range []string{"not_a_metric", "", "Upload", "adoptions", "manual:3 profile links"} {
		t.Run("not accepted as a key/"+key, func(t *testing.T) {
			if IsMetricReqKey(key) {
				t.Errorf("IsMetricReqKey(%q) = true, want false", key)
			}
		})
	}

	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			if got := tc.req.Needs(tc.key); got != tc.want {
				t.Errorf("Needs(%q) = %v, want %v", tc.key, got, tc.want)
			}
		})
	}
}
