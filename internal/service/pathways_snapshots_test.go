package service

import (
	"context"
	"testing"

	"github.com/TrackerSquared/TrackerSquared/internal/domain"
)

// Membership in the pathways data comes from the user's trackers. Only active trackers
// count: a disabled tracker is one the user isn't tracking, so it isn't a starting point
// for routes. If a tracker's data can't be read, that is an error, not "not a member".

// snapshotsApp adds a tracker whose definition is named defName and returns the app and
// the pathways service built over the embedded dataset.
func snapshotsApp(t *testing.T, slug, defName string, active bool) (*testApp, *PathwayService) {
	t.Helper()
	a := newTestApp(t)
	a.addDefinition(&domain.Definition{Slug: slug, Name: defName, DefaultURLs: []string{"https://" + slug + ".example"}})
	a.seedTracker(slug, active)
	s, err := NewPathwayService(a.registry, a.progression)
	if err != nil {
		t.Fatalf("NewPathwayService: %v", err)
	}
	return a, s
}

func TestPathwaysInactiveTrackerNotMember(t *testing.T) {
	_, s := snapshotsApp(t, "red", "Redacted", false)
	ctx := context.Background()

	t.Run("tracker list", func(t *testing.T) {
		list, err := s.GetTrackers(ctx)
		if err != nil {
			t.Fatalf("GetTrackers: %v", err)
		}
		if pt := pathwayTracker(t, list, "Redacted"); pt.IsMember {
			t.Errorf("GetTrackers: Redacted is_member = true, want false (tracker is inactive)")
		}
	})

	t.Run("tracker detail", func(t *testing.T) {
		detail, err := s.GetTracker(ctx, "Redacted")
		if err != nil {
			t.Fatalf("GetTracker(Redacted): %v", err)
		}
		if detail.IsMember {
			t.Errorf("GetTracker(Redacted): is_member = true, want false (tracker is inactive)")
		}
		for _, r := range detail.RoutesOut {
			if r.Progress != nil {
				t.Errorf("GetTracker(Redacted): route to %s has progress, but the tracker is inactive", r.To)
				break
			}
		}
	})

	t.Run("joinable", func(t *testing.T) {
		routes, err := s.GetJoinable(ctx, domain.RouteFilter{})
		if err != nil {
			t.Fatalf("GetJoinable: %v", err)
		}
		for _, r := range routes {
			if r.From == "Redacted" {
				t.Errorf("GetJoinable: route %s → %s starts from an inactive tracker", r.From, r.To)
			}
		}
	})

	t.Run("routes to", func(t *testing.T) {
		detail, err := s.GetTracker(ctx, "Redacted")
		if err != nil || len(detail.RoutesOut) == 0 {
			t.Fatalf("GetTracker(Redacted): %v, %d routes out", err, len(detail.RoutesOut))
		}
		dest := detail.RoutesOut[0].To
		routes, err := s.GetRoutesTo(ctx, dest, domain.RouteFilter{})
		if err != nil {
			t.Fatalf("GetRoutesTo(%s): %v", dest, err)
		}
		if len(routes) != 0 {
			t.Errorf("GetRoutesTo(%s): %d routes, want 0 (the only tracker is inactive)", dest, len(routes))
		}
	})
}

// A tracker whose data can't be read must fail the request. Dropping it from the snapshots
// instead would show the user as "not a member" of a tracker they are in.
func TestPathwaysSnapshotLookupFailureIsError(t *testing.T) {
	cases := []struct {
		name  string
		table string // dropped so this tracker's lookup fails
	}{
		{"data point lookup fails", "data_points"},
		{"custom metric lookup fails", "tracker_custom_metrics"},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			a, s := snapshotsApp(t, "red", "Redacted", true)
			ctx := context.Background()
			if _, err := a.db.Exec("DROP TABLE " + c.table); err != nil {
				t.Fatalf("drop %s: %v", c.table, err)
			}

			if list, err := s.GetTrackers(ctx); err == nil {
				pt := pathwayTracker(t, list, "Redacted")
				t.Errorf("GetTrackers: no error, want one (is_member = %v)", pt.IsMember)
			}
			if detail, err := s.GetTracker(ctx, "Redacted"); err == nil {
				t.Errorf("GetTracker(Redacted): no error, want one (is_member = %v)", detail.IsMember)
			}
			if _, err := s.GetJoinable(ctx, domain.RouteFilter{}); err == nil {
				t.Errorf("GetJoinable: no error, want one")
			}
		})
	}
}

// A tracker can lose its definition (a custom definition file removed after it was added).
// It can't be matched to the pathways data, so it isn't a member of anything, but it must
// not stop the user's other trackers counting.
func TestPathwaysTrackerWithoutDefinition(t *testing.T) {
	a, s := snapshotsApp(t, "red", "Redacted", true)
	a.seedTrackerWithoutDefinition("nodef1", true)
	a.seedTrackerWithoutDefinition("nodef2", true)

	list, err := s.GetTrackers(context.Background())
	if err != nil {
		t.Fatalf("GetTrackers: %v", err)
	}
	if pt := pathwayTracker(t, list, "Redacted"); !pt.IsMember {
		t.Errorf("GetTrackers: Redacted is_member = false, want true")
	}
}
