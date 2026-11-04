package service

import (
	"context"
	"slices"
	"testing"

	"github.com/TrackerSquared/TrackerSquared/internal/domain"
)

// Some trackers in the pathways data are only ever invite destinations: no tracker entry
// of their own, but other trackers invite to them (HDPlus, PeerGarden, ...). They are
// still trackers, so they must be listed, viewable and matched to the user's trackers
// like any other, with empty info.

// destinationOnly returns the invite destinations that have no tracker entry in the
// dataset.
func destinationOnly(s *PathwayService) []string {
	var out []string
	for _, tr := range s.invites.Trackers {
		for to := range tr.Invites {
			if _, ok := s.invites.Trackers[to]; !ok && !slices.Contains(out, to) {
				out = append(out, to)
			}
		}
	}
	slices.Sort(out)
	return out
}

func newPathways(t *testing.T) *PathwayService {
	t.Helper()
	a := newTestApp(t)
	s, err := NewPathwayService(a.registry, a.progression)
	if err != nil {
		t.Fatalf("NewPathwayService: %v", err)
	}
	return s
}

func TestPathwaysDestinationOnlyListed(t *testing.T) {
	s := newPathways(t)
	dests := destinationOnly(s)
	if len(dests) == 0 {
		t.Skip("every destination has a tracker entry in the dataset")
	}

	list, err := s.GetTrackers(context.Background())
	if err != nil {
		t.Fatalf("GetTrackers: %v", err)
	}
	listed := map[string]*domain.PathwayTracker{}
	for _, pt := range list {
		listed[pt.Name] = pt
	}
	for _, name := range dests {
		pt, ok := listed[name]
		if !ok {
			t.Errorf("GetTrackers: %s is an invite destination but isn't listed", name)
			continue
		}
		if pt.RoutesInCount == 0 {
			t.Errorf("GetTrackers: %s num_routes_in = 0, want the invites to it counted", name)
		}
		if pt.RoutesOutCount != 0 {
			t.Errorf("GetTrackers: %s num_routes_out = %d, want 0", name, pt.RoutesOutCount)
		}
	}
}

// Every tracker in the list can be opened.
func TestPathwaysEveryListedTrackerViewable(t *testing.T) {
	s := newPathways(t)
	ctx := context.Background()
	list, err := s.GetTrackers(ctx)
	if err != nil {
		t.Fatalf("GetTrackers: %v", err)
	}
	for _, pt := range list {
		if _, err := s.GetTracker(ctx, pt.Name); err != nil {
			t.Errorf("GetTracker(%s): %v, but it's in the tracker list", pt.Name, err)
		}
	}
}

func TestPathwaysDestinationOnlyDetail(t *testing.T) {
	s := newPathways(t)
	dests := destinationOnly(s)
	if len(dests) == 0 {
		t.Skip("every destination has a tracker entry in the dataset")
	}
	for _, name := range dests {
		t.Run(name, func(t *testing.T) {
			detail, err := s.GetTracker(context.Background(), name)
			if err != nil {
				t.Fatalf("GetTracker(%s): %v, want the tracker with its routes in", name, err)
			}
			if detail.Name != name {
				t.Errorf("name = %q, want %q", detail.Name, name)
			}
			if len(detail.RoutesIn) == 0 {
				t.Errorf("no routes in, want the invites to %s", name)
			}
			for _, r := range detail.RoutesIn {
				if r.To != name {
					t.Errorf("route in from %s goes to %s, want %s", r.From, r.To, name)
				}
			}
			if len(detail.RoutesOut) != 0 {
				t.Errorf("routes out = %d, want none", len(detail.RoutesOut))
			}
		})
	}
}

// Being a member of a destination-only tracker is recognised the same way as any other,
// ignoring case.
func TestPathwaysDestinationOnlyMembership(t *testing.T) {
	probe := newPathways(t)
	dests := destinationOnly(probe)
	if len(dests) == 0 {
		t.Skip("every destination has a tracker entry in the dataset")
	}
	name := dests[0]

	for _, defName := range []string{name, swapCase(name)} {
		t.Run(defName, func(t *testing.T) {
			a := newTestApp(t)
			s := a.pathwaysMember("member", defName)
			ctx := context.Background()

			list, err := s.GetTrackers(ctx)
			if err != nil {
				t.Fatalf("GetTrackers: %v", err)
			}
			if pt := pathwayTracker(t, list, name); !pt.IsMember {
				t.Errorf("GetTrackers: %s is_member = false, want true (definition named %q)", name, defName)
			}

			detail, err := s.GetTracker(ctx, name)
			if err != nil {
				t.Fatalf("GetTracker(%s): %v", name, err)
			}
			if !detail.IsMember {
				t.Errorf("GetTracker(%s): is_member = false, want true (definition named %q)", name, defName)
			}
		})
	}
}

func swapCase(s string) string {
	out := []rune(s)
	for i, r := range out {
		switch {
		case r >= 'a' && r <= 'z':
			out[i] = r - 'a' + 'A'
		case r >= 'A' && r <= 'Z':
			out[i] = r - 'A' + 'a'
		}
	}
	return string(out)
}
