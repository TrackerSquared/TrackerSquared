package service

import (
	"slices"
	"strings"
	"testing"

	"github.com/TrackerSquared/TrackerSquared/internal/domain"
	"github.com/TrackerSquared/TrackerSquared/internal/platform/tracker"
)

// A10: classes that come from the pathways data rather than the tracker's definition.
// The dataset only says what a class requires, not where it sits on the tracker's
// ladder, so its tier means nothing and can't be compared with the member's class.

// A class only the pathways data knows is judged by its requirements, never by tier: a
// member in a definition class isn't assumed to hold it.
func TestGroupProgressionPathwaysClassNotHeldByTier(t *testing.T) {
	cases := []struct {
		name    string
		current string
	}{
		{"lowest class", "Crab"},
		{"highest class", "Leviathan"},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			// 30 days meets neither Prometheus (240 days) nor Titan (730 days).
			snap := lstSnapshot(30, tc.current, lstPoint())
			rp := routeProgression(t, snap, domain.Route{ReqGroups: pathwayInviteGroups()})

			if got := groupNames(groupsOf(rp)); !slices.Equal(got, []string{"Prometheus", "Titan"}) {
				t.Fatalf("group progression for %v, want Prometheus and Titan judged by requirements", got)
			}
			for _, g := range rp.GroupProgression {
				if g.IsMet {
					t.Errorf("group %s met for a %s, want not met: it isn't an LST class", g.Name, tc.current)
				}
				if g.Remaining.AccountAge == nil {
					t.Errorf("group %s has no remaining account age", g.Name)
				}
			}
			if rp.IsMet {
				t.Errorf("route met, want not met")
			}
		})
	}
}

// The fallback path end to end: a definition with no invite-forum class makes
// requiredGroups use the pathways data, and those classes must not then count as held.
func TestRouteProgressionFallbackClassesNotHeld(t *testing.T) {
	s := &PathwayService{}
	def := []domain.UserGroup{pGroup("User", 0, "", domain.Requirements{}, nil)}
	reqGroups := s.requiredGroups(domain.Invite{InviteForums: true}, def, pathwayInviteGroups())

	snap := lstSnapshot(30, "", lstPoint())
	snap.Tracker.Definition = domain.Definition{Name: "Aither", UserGroups: def}
	snap.Tracker.GroupEvent = &domain.GroupEvent{TrackerSlug: "lst", ToGroup: "User"}

	rp := routeProgression(t, snap, domain.Route{Invite: domain.Invite{InviteForums: true}, ReqGroups: reqGroups})
	for _, g := range rp.GroupProgression {
		if g.IsMet {
			t.Errorf("group %s met for a User after 30 days, want not met", g.Name)
		}
	}
	if rp.IsMet {
		t.Errorf("route met for a User after 30 days, want not met")
	}
}

// A route naming a class nobody describes keeps that requirement. It must not be swapped
// for the invite-forum classes, which are a different (usually lower) bar: PTP -> HDBits
// needs Torrent Master, not PTP's invite class Power User.
func TestRequiredGroupsUnknownClassNotReplaced(t *testing.T) {
	s := &PathwayService{}
	cases := []struct {
		name      string
		invite    domain.Invite
		defGroups []domain.UserGroup
	}{
		{
			"no definition",
			domain.Invite{Metrics: domain.Requirements{UserGroup: new("Torrent Master")}},
			nil,
		},
		{
			"definition without the class",
			domain.Invite{Metrics: domain.Requirements{UserGroup: new("Kraken")}},
			lstGroups(),
		},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			got := groupNames(s.requiredGroups(tc.invite, tc.defGroups, pathwayInviteGroups()))
			want := *tc.invite.Metrics.UserGroup
			for _, name := range got {
				if name != want {
					t.Errorf("requiredGroups = %v: %s isn't what the route asks for (%s)", got, name, want)
				}
			}
		})
	}
}

// Over the real data, every class a route names on a tracker we have a definition for
// is a class in that definition. Otherwise it's dropped or compared on the wrong ladder.
func TestPathwaysRouteClassesInDefinition(t *testing.T) {
	a := newTestApp(t)
	registry, err := tracker.NewRegistry("../../definitions", t.TempDir())
	if err != nil {
		t.Fatalf("NewRegistry: %v", err)
	}
	s, err := NewPathwayService(registry, a.progression)
	if err != nil {
		t.Fatalf("NewPathwayService: %v", err)
	}

	var bad []string
	for from, tr := range s.invites.Trackers {
		def, ok := registry.GetName(from)
		if !ok {
			continue
		}
		for to, inv := range tr.Invites {
			for _, name := range inv.Metrics.Groups() {
				if _, err := def.FindGroup(name); err != nil {
					bad = append(bad, from+" -> "+to+": "+name)
				}
			}
		}
	}
	slices.Sort(bad)
	if len(bad) > 0 {
		t.Errorf("%d route classes aren't in the tracker's definition:\n%s", len(bad), strings.Join(bad, "\n"))
	}
}

// Classes only the pathways data knows narrow the same way as definition classes: when
// the member meets some of their requirements, only those are shown.
func TestGroupProgressionPathwaysClassEligible(t *testing.T) {
	// 300 days meets Prometheus (240 days) but not Titan (730 days).
	snap := lstSnapshot(300, "Crab", lstPoint())
	rp := routeProgression(t, snap, domain.Route{ReqGroups: pathwayInviteGroups()})

	if got := groupNames(groupsOf(rp)); !slices.Equal(got, []string{"Prometheus"}) {
		t.Fatalf("group progression for %v, want only Prometheus", got)
	}
	if g := rp.GroupProgression[0]; g.IsMet || !g.IsEligible {
		t.Errorf("Prometheus: is_met = %v, is_eligible = %v; want eligible, not met", g.IsMet, g.IsEligible)
	}
	if rp.IsMet {
		t.Errorf("route met, want not met: an eligible class isn't a held one")
	}
}
