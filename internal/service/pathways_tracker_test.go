package service

import (
	"context"
	"maps"
	"slices"
	"testing"
	"time"

	"github.com/TrackerSquared/TrackerSquared/internal/domain"
)

// A tracker's detail lists the classes that can send invites. Our definition wins where
// it says which classes unlock the invite forums: the lowest such class on each track,
// the same classes a route out of that tracker needs. Otherwise the pathways data's
// classes are used.

// pathwaysService builds the pathways service over the embedded dataset with whatever
// definitions and trackers the test has set up.
func (a *testApp) pathwaysService() *PathwayService {
	a.t.Helper()
	s, err := NewPathwayService(a.registry, a.progression)
	if err != nil {
		a.t.Fatalf("NewPathwayService: %v", err)
	}
	return s
}

func inviteGroupNames(t *testing.T, s *PathwayService, name string) []string {
	t.Helper()
	detail, err := s.GetTracker(context.Background(), name)
	if err != nil {
		t.Fatalf("GetTracker(%s): %v", name, err)
	}
	return groupNames(detail.InviteGroups)
}

// AlphaRatio in the pathways data says Sphinx, and has invite-forum routes out. Giving our
// AlphaRatio definition LST-shaped classes makes it obvious which source the answer came from.
func alphaRatioDefinition(groups []domain.UserGroup) *domain.Definition {
	return &domain.Definition{
		Slug:        "alpharatio",
		Name:        "AlphaRatio",
		DefaultURLs: []string{"https://alpharatio.example"},
		UserGroups:  groups,
	}
}

func TestGetTrackerInviteGroupsFromDefinition(t *testing.T) {
	want := []string{"Sailboat", "Whale"} // lowest invite-forum class on each track

	t.Run("member", func(t *testing.T) {
		a := newTestApp(t)
		a.addDefinition(alphaRatioDefinition(lstGroups()))
		a.seedTracker("alpharatio", true)
		if got := inviteGroupNames(t, a.pathwaysService(), "AlphaRatio"); !slices.Equal(got, want) {
			t.Errorf("invite groups = %v, want %v", got, want)
		}
	})

	// The definition is known whether or not the user has joined, so membership must
	// not change which classes are listed.
	t.Run("not a member", func(t *testing.T) {
		a := newTestApp(t)
		a.addDefinition(alphaRatioDefinition(lstGroups()))
		if got := inviteGroupNames(t, a.pathwaysService(), "AlphaRatio"); !slices.Equal(got, want) {
			t.Errorf("invite groups = %v, want %v", got, want)
		}
	})
}

// A definition that doesn't say which classes unlock the invite forums can't answer the
// question, so the pathways data's classes are used, as they are for routes.
func TestGetTrackerInviteGroupsDefinitionWithoutInviteForums(t *testing.T) {
	groups := []domain.UserGroup{
		pGroup("User", 0, "", domain.Requirements{}, nil),
		pGroup("Power User", 1, "", domain.Requirements{Ratio: new(1.0)}, nil),
	}
	want := []string{"Sphinx"} // the pathways data's class

	for _, member := range []bool{true, false} {
		t.Run(map[bool]string{true: "member", false: "not a member"}[member], func(t *testing.T) {
			a := newTestApp(t)
			a.addDefinition(alphaRatioDefinition(groups))
			if member {
				a.seedTracker("alpharatio", true)
			}
			if got := inviteGroupNames(t, a.pathwaysService(), "AlphaRatio"); !slices.Equal(got, want) {
				t.Errorf("invite groups = %v, want %v", got, want)
			}
		})
	}
}

// The detail lists the same classes that a route out of the tracker needs when its
// invite is from the invite forums.
func TestGetTrackerInviteGroupsMatchRoutes(t *testing.T) {
	a := newTestApp(t)
	a.addDefinition(alphaRatioDefinition(lstGroups()))
	a.seedTracker("alpharatio", true)
	s := a.pathwaysService()

	detail, err := s.GetTracker(context.Background(), "AlphaRatio")
	if err != nil {
		t.Fatalf("GetTracker(AlphaRatio): %v", err)
	}
	want := groupNames(detail.InviteGroups)
	checked := false
	for _, r := range detail.RoutesOut {
		if !r.Invite.InviteForums {
			continue
		}
		checked = true
		if got := groupNames(r.ReqGroups); !slices.Equal(got, want) {
			t.Errorf("route to %s needs %v, detail lists %v", r.To, got, want)
		}
	}
	if !checked {
		t.Fatal("no invite-forum route out of AlphaRatio in the dataset; the test checks nothing")
	}
}

// With no definition, every tracker lists the pathways data's classes.
func TestGetTrackerInviteGroupsWithoutDefinition(t *testing.T) {
	s := newTestApp(t).pathwaysService()

	sawGroups := false
	for name, inv := range s.invites.Trackers {
		want := groupNames(inv.InviteGroups)
		if got := inviteGroupNames(t, s, name); !slices.Equal(got, want) {
			t.Errorf("GetTracker(%s): invite groups = %v, want %v", name, got, want)
		}
		if len(want) > 0 {
			sawGroups = true
		}
	}
	if !sawGroups {
		t.Fatal("no tracker in the dataset has invite groups; the test checks nothing")
	}
}

// A tracker with no known invite classes has an empty list, not a missing one, like
// every other list on the detail.
func TestGetTrackerInviteGroupsNeverNil(t *testing.T) {
	s := newTestApp(t).pathwaysService()
	ctx := context.Background()

	for name := range s.invites.Trackers {
		detail, err := s.GetTracker(ctx, name)
		if err != nil {
			t.Fatalf("GetTracker(%s): %v", name, err)
		}
		if detail.InviteGroups == nil {
			t.Errorf("GetTracker(%s): invite groups = nil, want an empty list", name)
		}
	}
}

// Invite progression: for a member, the detail says how far they are from each listed
// invite class and invite milestone, judged the same way as a route's classes.

// alphaRatioMember is a member of AlphaRatio, with our definition giving it groups and
// milestones, who joined daysAgo days ago, is in group (empty for none) and has dp.
func alphaRatioMember(t *testing.T, groups []domain.UserGroup, milestones []domain.Milestone, daysAgo int, group string, dp *domain.DataPoint) *PathwayService {
	t.Helper()
	a := newTestApp(t)
	def := alphaRatioDefinition(groups)
	def.Milestones = milestones
	a.addDefinition(def)
	tr := a.seedTracker("alpharatio", true)

	joined := time.Now().UTC().Add(-time.Duration(daysAgo) * pDay).Truncate(time.Second)
	tr.JoinDate = &joined
	if err := a.trackerRepo.Update(a.ctx, tr); err != nil {
		t.Fatalf("set join date: %v", err)
	}
	if dp != nil {
		dp.TrackerSlug = tr.Slug
		dp.Timestamp = baseTime
		dp.DataSource = domain.APISource
		a.seedPoint(dp)
	}
	if group != "" {
		tr = a.mustTracker(tr.Slug)
		if _, err := a.groups.IngestGroup(a.ctx, group, tr, time.Now()); err != nil {
			t.Fatalf("IngestGroup: %v", err)
		}
	}
	return a.pathwaysService()
}

func trackerDetail(t *testing.T, s *PathwayService, name string) *domain.PathwayTrackerWithRoutes {
	t.Helper()
	detail, err := s.GetTracker(context.Background(), name)
	if err != nil {
		t.Fatalf("GetTracker(%s): %v", name, err)
	}
	return detail
}

func inviteMilestone(name string, req domain.Requirements, unlocks []domain.Unlock) domain.Milestone {
	return domain.Milestone{Name: name, Requirements: req, Unlocks: unlocks}
}

// There is nothing to measure for a tracker the user hasn't joined.
func TestGetTrackerInviteProgressionNotMember(t *testing.T) {
	a := newTestApp(t)
	a.addDefinition(alphaRatioDefinition(lstGroups()))
	if p := trackerDetail(t, a.pathwaysService(), "AlphaRatio").Progression; p != nil {
		t.Errorf("progression = %+v, want none for a non-member", p)
	}
}

// A member who holds none of the invite classes sees each one, unmet, with what's left.
func TestGetTrackerInviteProgressionClassNotHeld(t *testing.T) {
	// 30 days in: short of Whale (120 days) and Sailboat (180 days).
	s := alphaRatioMember(t, lstGroups(), nil, 30, "", lstPoint())
	p := trackerDetail(t, s, "AlphaRatio").Progression
	if p == nil {
		t.Fatal("progression = nil, want progress for a member")
	}
	var names []string
	for _, g := range p.Groups {
		names = append(names, g.Name)
		if g.IsMet {
			t.Errorf("%s met, want not met", g.Name)
		}
		if g.Remaining.AccountAge == nil {
			t.Errorf("%s has no remaining account age", g.Name)
		}
	}
	slices.Sort(names)
	if want := []string{"Sailboat", "Whale"}; !slices.Equal(names, want) {
		t.Errorf("progression groups = %v, want %v", names, want)
	}
}

// A member already in an invite class, or one above it on the same track, has met it.
func TestGetTrackerInviteProgressionClassHeld(t *testing.T) {
	for _, current := range []string{"Sailboat", "Ship"} {
		t.Run(current, func(t *testing.T) {
			s := alphaRatioMember(t, lstGroups(), nil, 30, current, lstPoint())
			p := trackerDetail(t, s, "AlphaRatio").Progression
			if p == nil {
				t.Fatal("progression = nil, want progress for a member")
			}
			met := false
			for _, g := range p.Groups {
				met = met || g.IsMet
			}
			if !met {
				t.Errorf("no invite class met for a %s: %+v", current, p.Groups)
			}
		})
	}
}

// When the definition has no invite class, progress is measured against the pathways
// data's classes, the ones the detail lists.
func TestGetTrackerInviteProgressionFallbackClasses(t *testing.T) {
	groups := []domain.UserGroup{pGroup("User", 0, "", domain.Requirements{}, nil)}
	s := alphaRatioMember(t, groups, nil, 30, "User", lstPoint())
	detail := trackerDetail(t, s, "AlphaRatio")
	if detail.Progression == nil {
		t.Fatal("progression = nil, want progress for a member")
	}
	var got []domain.UserGroup
	for _, g := range detail.Progression.Groups {
		got = append(got, g.UserGroup)
	}
	if want := groupNames(detail.InviteGroups); !slices.Equal(groupNames(got), want) {
		t.Errorf("progression groups = %v, want the listed invite groups %v", groupNames(got), want)
	}
}

// Every milestone that unlocks the invite forums gets progress; other milestones don't.
func TestGetTrackerInviteProgressionMilestones(t *testing.T) {
	milestones := []domain.Milestone{
		// lstPoint has ratio 2.
		inviteMilestone("Easy Invites", domain.Requirements{Ratio: new(1.0)}, inviteUnlock),
		inviteMilestone("Hard Invites", domain.Requirements{Ratio: new(3.0)}, inviteUnlock),
		inviteMilestone("Freeleech", domain.Requirements{Ratio: new(1.0)}, []domain.Unlock{{Type: domain.UnlockType("freeleech")}}),
	}
	s := alphaRatioMember(t, lstGroups(), milestones, 30, "", lstPoint())
	detail := trackerDetail(t, s, "AlphaRatio")

	var listed []string
	for _, m := range detail.InviteMilestones {
		listed = append(listed, m.Name)
	}
	slices.Sort(listed)
	if want := []string{"Easy Invites", "Hard Invites"}; !slices.Equal(listed, want) {
		t.Errorf("invite milestones = %v, want %v", listed, want)
	}

	if detail.Progression == nil {
		t.Fatal("progression = nil, want progress for a member")
	}
	met := map[string]bool{}
	for _, m := range detail.Progression.Milestones {
		met[m.Name] = m.IsMet
	}
	want := map[string]bool{"Easy Invites": true, "Hard Invites": false}
	if !maps.Equal(met, want) {
		t.Errorf("milestone progress (name: met) = %v, want %v", met, want)
	}
}

// has_invite_forums: a member has the invite forums when they hold a class that unlocks
// them (or one above it on the same track), or have met a milestone that unlocks them.
// The tracker list and the tracker's detail must agree.

func hasInviteForums(t *testing.T, s *PathwayService, name string) (list, detail bool) {
	t.Helper()
	trackers, err := s.GetTrackers(context.Background())
	if err != nil {
		t.Fatalf("GetTrackers: %v", err)
	}
	return pathwayTracker(t, trackers, name).HasInviteForums, trackerDetail(t, s, name).HasInviteForums
}

func TestHasInviteForums(t *testing.T) {
	// lstPoint has ratio 2.
	easy := []domain.Milestone{inviteMilestone("Invites", domain.Requirements{Ratio: new(1.0)}, inviteUnlock)}
	hard := []domain.Milestone{inviteMilestone("Invites", domain.Requirements{Ratio: new(3.0)}, inviteUnlock)}
	freeleech := []domain.Milestone{inviteMilestone("Freeleech", domain.Requirements{Ratio: new(1.0)}, []domain.Unlock{{Type: domain.UnlockType("freeleech")}})}

	cases := []struct {
		name       string
		milestones []domain.Milestone
		daysAgo    int
		group      string
		want       bool
	}{
		{"in the invite class", nil, 30, "Sailboat", true},
		{"above the invite class on its track", nil, 30, "Ship", true},
		{"in a class without the unlock", nil, 30, "Crab", false},
		{"below the invite class on its track", nil, 30, "Lobster", false},
		{"no class known", nil, 30, "", false},
		// 400 days, ratio 2, 20 uploads meets Sailboat and Whale, but the tracker
		// hasn't promoted them yet.
		{"eligible for the invite class but not promoted", nil, 400, "Crab", false},
		{"invite milestone met", easy, 30, "Crab", true},
		{"invite milestone not met", hard, 30, "Crab", false},
		{"other milestone met", freeleech, 30, "Crab", false},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			s := alphaRatioMember(t, lstGroups(), tc.milestones, tc.daysAgo, tc.group, lstPoint())
			list, detail := hasInviteForums(t, s, "AlphaRatio")
			if list != tc.want {
				t.Errorf("tracker list: has_invite_forums = %v, want %v", list, tc.want)
			}
			if detail != tc.want {
				t.Errorf("tracker detail: has_invite_forums = %v, want %v", detail, tc.want)
			}
		})
	}
}
