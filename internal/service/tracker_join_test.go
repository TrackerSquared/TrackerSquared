package service

import (
	"errors"
	"testing"

	"github.com/TrackerSquared/TrackerSquared/internal/domain"
)

func invitedFrom(from string) domain.Join {
	return domain.Join{Method: new(domain.InviteJoin), From: new(from)}
}

// seedJoinedTracker adds a tracker through the service, with a definition, joined from another slug.
func (a *testApp) seedJoinedTracker(slug, from string) *domain.Tracker {
	a.t.Helper()
	tr := a.seedTracker(slug, true)
	tr.Join = invitedFrom(from)
	if err := a.trackers.UpdateTracker(a.ctx, tr); err != nil {
		a.t.Fatalf("join %s from %s: %v", slug, from, err)
	}
	return a.mustTracker(slug)
}

func joinedFromOf(tr *domain.Tracker) string {
	if tr.Join.From == nil {
		return "<nil>"
	}
	return *tr.Join.From
}

func TestAddTrackerJoinedFromItselfIsBadRequest(t *testing.T) {
	a := newTestApp(t)
	a.addDefinition(&domain.Definition{Slug: "abc", Name: "ABC", DefaultURLs: []string{"https://abc.example"}})
	tr := &domain.Tracker{Slug: "abc", Name: "ABC", URL: "https://abc.example", Join: invitedFrom("abc")}

	if err := a.trackers.AddTracker(a.ctx, tr); !errors.Is(err, domain.ErrBadRequest) {
		t.Errorf("AddTracker joined from itself = %v, want ErrBadRequest", err)
	}
	if n := a.rowCount("trackers", "slug = ?", "abc"); n != 0 {
		t.Errorf("tracker joined from itself was stored")
	}
}

func TestUpdateTrackerJoinedFromItselfIsBadRequest(t *testing.T) {
	a := newTestApp(t)
	tr := a.seedTracker("abc", true)
	tr.Join = invitedFrom("abc")

	if err := a.trackers.UpdateTracker(a.ctx, tr); !errors.Is(err, domain.ErrBadRequest) {
		t.Errorf("UpdateTracker joined from itself = %v, want ErrBadRequest", err)
	}
	if got := joinedFromOf(a.mustTracker("abc")); got != "<nil>" {
		t.Errorf("joined_from after a rejected update = %s, want it unchanged", got)
	}
}

// Closing a loop of two or three trackers is rejected and leaves the stored join alone.
func TestUpdateTrackerJoinCycleIsBadRequest(t *testing.T) {
	cases := []struct {
		name  string
		chain []string
	}{
		{"two trackers", []string{"a", "b"}},
		{"three trackers", []string{"a", "b", "c"}},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			a := newTestApp(t)
			first := a.seedTracker(c.chain[0], true)
			for i, slug := range c.chain[1:] {
				a.seedJoinedTracker(slug, c.chain[i])
			}
			last := c.chain[len(c.chain)-1]
			first.Join = invitedFrom(last)

			if err := a.trackers.UpdateTracker(a.ctx, first); !errors.Is(err, domain.ErrBadRequest) {
				t.Errorf("joining %s from %s = %v, want ErrBadRequest", first.Slug, last, err)
			}
			if got := joinedFromOf(a.mustTracker(first.Slug)); got != "<nil>" {
				t.Errorf("%s joined_from after a rejected update = %s, want it unchanged", first.Slug, got)
			}
		})
	}
}

// A tracker can already point at a slug that isn't tracked yet. Adding that tracker joined from
// its own child would close a loop, so it is rejected too.
func TestAddTrackerJoinCycleThroughUntrackedSlugIsBadRequest(t *testing.T) {
	a := newTestApp(t)
	a.seedJoinedTracker("child", "parent")
	a.addDefinition(&domain.Definition{Slug: "parent", Name: "Parent", DefaultURLs: []string{"https://parent.example"}})
	parent := &domain.Tracker{Slug: "parent", Name: "Parent", URL: "https://parent.example", Join: invitedFrom("child")}

	if err := a.trackers.AddTracker(a.ctx, parent); !errors.Is(err, domain.ErrBadRequest) {
		t.Errorf("AddTracker closing a loop = %v, want ErrBadRequest", err)
	}
	if n := a.rowCount("trackers", "slug = ?", "parent"); n != 0 {
		t.Errorf("tracker closing a loop was stored")
	}
}

// Chains may run through slugs that aren't tracked, and several trackers may share a source.
func TestJoinChainThroughUntrackedSlugIsAccepted(t *testing.T) {
	a := newTestApp(t)
	a.seedJoinedTracker("a", "dead")
	a.seedJoinedTracker("b", "a")
	a.seedJoinedTracker("c", "dead")

	a.addDefinition(&domain.Definition{Slug: "dead", Name: "Dead", DefaultURLs: []string{"https://dead.example"}})
	dead := &domain.Tracker{Slug: "dead", Name: "Dead", URL: "https://dead.example", Join: invitedFrom("elsewhere")}
	if err := a.trackers.AddTracker(a.ctx, dead); err != nil {
		t.Fatalf("adding the untracked source later = %v, want it accepted", err)
	}
	for slug, want := range map[string]string{"a": "dead", "b": "a", "c": "dead", "dead": "elsewhere"} {
		if got := joinedFromOf(a.mustTracker(slug)); got != want {
			t.Errorf("%s joined_from = %s, want %s", slug, got, want)
		}
	}
}

// Moving a tracker to a different source that doesn't make a loop is fine.
func TestUpdateTrackerChangesJoinedFrom(t *testing.T) {
	a := newTestApp(t)
	a.seedTracker("a", true)
	a.seedTracker("b", true)
	c := a.seedJoinedTracker("c", "a")
	c.Join = domain.Join{Method: new(domain.RecruitmentJoin), From: new("b")}

	if err := a.trackers.UpdateTracker(a.ctx, c); err != nil {
		t.Fatalf("UpdateTracker: %v", err)
	}
	if got := joinedFromOf(a.mustTracker("c")); got != "b" {
		t.Errorf("joined_from = %s, want b", got)
	}
}

// The service validates what it stores, whoever calls it, not just the HTTP handler.
func TestUpdateTrackerInvalidJoinIsBadRequest(t *testing.T) {
	cases := []struct {
		name string
		join domain.Join
	}{
		{"source with interview", domain.Join{Method: new(domain.InterviewJoin), From: new("red")}},
		{"source without a method", domain.Join{From: new("red")}},
		{"malformed source", domain.Join{Method: new(domain.InviteJoin), From: new("RED")}},
		{"empty note", domain.Join{Method: new(domain.OtherJoin), Note: new("")}},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			a := newTestApp(t)
			tr := a.seedTracker("abc", true)
			tr.Join = c.join

			if err := a.trackers.UpdateTracker(a.ctx, tr); !errors.Is(err, domain.ErrBadRequest) {
				t.Errorf("UpdateTracker = %v, want ErrBadRequest", err)
			}
			if got := a.mustTracker("abc").Join; got.Method != nil || got.From != nil || got.Note != nil {
				t.Errorf("join after a rejected update = %+v, want it unchanged", got)
			}
		})
	}
}

// A loop that is already stored (written straight to the repository) must not hang the check,
// and doesn't block trackers that aren't part of it.
func TestJoinCheckStopsOnAnExistingLoop(t *testing.T) {
	a := newTestApp(t)
	for _, slug := range []string{"x", "y"} {
		a.seedTracker(slug, true)
	}
	for slug, from := range map[string]string{"x": "y", "y": "x"} {
		tr := a.mustTracker(slug)
		tr.Join = invitedFrom(from)
		if err := a.trackerRepo.Update(a.ctx, tr); err != nil {
			t.Fatalf("plant loop: %v", err)
		}
	}

	a.addDefinition(&domain.Definition{Slug: "z", Name: "Z", DefaultURLs: []string{"https://z.example"}})
	z := &domain.Tracker{Slug: "z", Name: "Z", URL: "https://z.example", Join: invitedFrom("x")}
	if err := a.trackers.AddTracker(a.ctx, z); err != nil {
		t.Errorf("AddTracker joined from a tracker in someone else's loop = %v, want it accepted", err)
	}
}
