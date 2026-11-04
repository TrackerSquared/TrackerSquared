package service

import (
	"context"
	"strings"
	"testing"

	"github.com/TrackerSquared/TrackerSquared/internal/domain"
)

// Routes to a tracker are planned from each tracker the user is in. A route never passes
// through another tracker the user is in: they already have that account, so the route
// from it is its own (cheaper) result rather than a step to "rejoin" it.

// routesApp is a member of each tracker in members, over a pathways dataset where each
// tracker invites to the trackers listed against it.
func routesApp(t *testing.T, members []string, dataset map[string][]string) *PathwayService {
	t.Helper()
	a := newTestApp(t)
	for _, name := range members {
		slug := strings.ToLower(name)
		a.addDefinition(&domain.Definition{Slug: slug, Name: name, DefaultURLs: []string{"https://" + slug + ".example"}})
		a.seedTracker(slug, true)
	}

	// As Load does, but over this dataset instead of the embedded one.
	invites := domain.Invites{Trackers: map[string]*domain.TrackersInvites{}}
	for from, tos := range dataset {
		tr := &domain.TrackersInvites{Invites: map[string]domain.Invite{}}
		for _, to := range tos {
			tr.Invites[to] = domain.Invite{}
		}
		invites.Trackers[from] = tr
	}
	s := &PathwayService{
		definitions: a.registry,
		progress:    a.progression,
		invites:     invites,
		pathways:    map[string]*domain.RouteNode{},
		pathwaysTo:  map[string][]*domain.Route{},
		names:       map[string]string{},
	}
	for k := range invites.Trackers {
		n := s.getNode(k)
		n.Routes = append(n.Routes, s.getRoutes(invites, n)...)
		s.names[strings.ToLower(k)] = k
	}
	return s
}

// path renders a route as "A → B → C".
func path(r domain.FullRoute) string {
	if len(r.Routes) == 0 {
		return ""
	}
	names := []string{r.Routes[0].From}
	for _, hop := range r.Routes {
		names = append(names, hop.To)
	}
	return strings.Join(names, " → ")
}

func TestRoutesToSkipTrackersAlreadyIn(t *testing.T) {
	// Origin → Hop → Mid → Dest, and the user is in Origin and Mid. From Origin the only
	// way to Dest is through Mid, which the user is already in, so the one route is
	// Mid → Dest.
	members := []string{"Origin", "Mid"}
	s := routesApp(t, members, map[string][]string{
		"Origin": {"Hop"},
		"Hop":    {"Mid"},
		"Mid":    {"Dest"},
		"Dest":   {},
	})

	routes, err := s.GetRoutesTo(context.Background(), "Dest", domain.RouteFilter{})
	if err != nil {
		t.Fatalf("GetRoutesTo: %v", err)
	}

	var got []string
	for _, r := range routes {
		got = append(got, path(r))
	}
	if len(got) != 1 || got[0] != "Mid → Dest" {
		t.Errorf("GetRoutesTo(Dest) = %q, want [\"Mid → Dest\"]", got)
	}
	for _, r := range routes {
		for _, hop := range r.Routes[1:] {
			for _, m := range members {
				if hop.From == m {
					t.Errorf("route %s passes through %s, which the user is already in", path(r), m)
				}
			}
		}
	}
}

func TestRoutesToKeepRoutesAvoidingTrackersAlreadyIn(t *testing.T) {
	// Control: Origin → Hop → Dest doesn't touch Mid, so both origins have a route.
	s := routesApp(t, []string{"Origin", "Mid"}, map[string][]string{
		"Origin": {"Hop"},
		"Hop":    {"Dest"},
		"Mid":    {"Dest"},
		"Dest":   {},
	})

	routes, err := s.GetRoutesTo(context.Background(), "Dest", domain.RouteFilter{})
	if err != nil {
		t.Fatalf("GetRoutesTo: %v", err)
	}

	got := map[string]bool{}
	for _, r := range routes {
		got[path(r)] = true
	}
	for _, want := range []string{"Origin → Hop → Dest", "Mid → Dest"} {
		if !got[want] {
			t.Errorf("GetRoutesTo(Dest) is missing %s; got %v", want, got)
		}
	}
	if len(routes) != 2 {
		t.Errorf("GetRoutesTo(Dest) returned %d routes, want 2; got %v", len(routes), got)
	}
}
