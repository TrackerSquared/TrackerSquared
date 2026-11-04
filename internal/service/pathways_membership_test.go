package service

import (
	"context"
	"testing"

	"github.com/TrackerSquared/TrackerSquared/internal/domain"
)

// Membership in the pathways data is matched on the definition's name, exactly. The
// generator publishes trackers under the definition's name, using trackerAliases in
// exceptions.yaml where upstream spells it differently (upstream's "MyAnonamouse" is
// published as "MyAnonaMouse").

// pathwaysMember adds the user as a member of a tracker whose definition is named
// defName, and returns the pathways service built over the embedded dataset.
func (a *testApp) pathwaysMember(slug, defName string) *PathwayService {
	a.t.Helper()
	a.addDefinition(&domain.Definition{Slug: slug, Name: defName, DefaultURLs: []string{"https://" + slug + ".example"}})
	a.seedTracker(slug, true)
	s, err := NewPathwayService(a.registry, a.progression)
	if err != nil {
		a.t.Fatalf("NewPathwayService: %v", err)
	}
	return s
}

func pathwayTracker(t *testing.T, list []*domain.PathwayTracker, name string) *domain.PathwayTracker {
	t.Helper()
	for _, pt := range list {
		if pt.Name == name {
			return pt
		}
	}
	t.Fatalf("%s is not in the pathways dataset", name)
	return nil
}

func TestPathwaysMembershipUsesDefinitionName(t *testing.T) {
	cases := []struct {
		name     string
		defName  string // the name in our definition
		pathways string // the name in the pathways dataset
	}{
		// Control: upstream already uses the definition's name.
		{"same name upstream", "Redacted", "Redacted"},
		// Upstream spells these differently; trackerAliases renames them.
		{"aliased MyAnonamouse", "MyAnonaMouse", "MyAnonaMouse"},
		{"aliased seedpool", "Seedpool", "Seedpool"},
		{"aliased RetroFlix", "Retroflix", "Retroflix"},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			a := newTestApp(t)
			s := a.pathwaysMember("member", c.defName)
			ctx := context.Background()

			t.Run("tracker list", func(t *testing.T) {
				list, err := s.GetTrackers(ctx)
				if err != nil {
					t.Fatalf("GetTrackers: %v", err)
				}
				if pt := pathwayTracker(t, list, c.pathways); !pt.IsMember {
					t.Errorf("GetTrackers: %s is_member = false, want true (definition named %q)", c.pathways, c.defName)
				}
			})

			t.Run("tracker detail", func(t *testing.T) {
				detail, err := s.GetTracker(ctx, c.pathways)
				if err != nil {
					t.Fatalf("GetTracker(%s): %v", c.pathways, err)
				}
				if !detail.IsMember {
					t.Errorf("GetTracker(%s): is_member = false, want true (definition named %q)", c.pathways, c.defName)
				}
				if len(detail.RoutesOut) == 0 {
					t.Fatalf("GetTracker(%s): no routes out to check", c.pathways)
				}
				for _, r := range detail.RoutesOut {
					if r.Progress == nil {
						t.Errorf("GetTracker(%s): route to %s has no progress, but the user is a member", c.pathways, r.To)
						break
					}
				}
			})

			t.Run("routes in from the member tracker", func(t *testing.T) {
				detail, err := s.GetTracker(ctx, c.pathways)
				if err != nil {
					t.Fatalf("GetTracker(%s): %v", c.pathways, err)
				}
				if len(detail.RoutesOut) == 0 {
					t.Fatalf("GetTracker(%s): no routes out", c.pathways)
				}
				dest := detail.RoutesOut[0].To
				other, err := s.GetTracker(ctx, dest)
				if err != nil {
					t.Fatalf("GetTracker(%s): %v", dest, err)
				}
				for _, r := range other.RoutesIn {
					if r.From != c.pathways {
						continue
					}
					if r.Progress == nil {
						t.Errorf("GetTracker(%s): route in from %s has no progress, but the user is a member there", dest, c.pathways)
					}
					return
				}
				t.Fatalf("GetTracker(%s): no route in from %s", dest, c.pathways)
			})

			// The route planner starts from the user's trackers, looked up in the dataset by
			// name, so these break too if the names don't line up (including if they're
			// lower-cased on one side only).
			t.Run("routes from the member tracker", func(t *testing.T) {
				detail, err := s.GetTracker(ctx, c.pathways)
				if err != nil || len(detail.RoutesOut) == 0 {
					t.Fatalf("GetTracker(%s): %v, %d routes out", c.pathways, err, len(detail.RoutesOut))
				}
				dest := detail.RoutesOut[0].To
				routes, err := s.GetRoutesTo(ctx, dest, domain.RouteFilter{})
				if err != nil {
					t.Fatalf("GetRoutesTo(%s): %v", dest, err)
				}
				if len(routes) == 0 {
					t.Errorf("GetRoutesTo(%s): no route, but %s (a member) invites there directly", dest, c.pathways)
				}
			})
		})
	}
}
