package service

import (
	"context"
	"errors"
	"slices"
	"strconv"
	"testing"

	"github.com/TrackerSquared/TrackerSquared/internal/domain"
)

// A slug is permanent and must name a loaded definition, so AddTracker refuses
// anything else and stores nothing.
func TestAddTrackerRejectsBadSlugs(t *testing.T) {
	cases := []struct {
		name string
		slug string
		want error
	}{
		{"empty", "", domain.ErrBadRequest},
		{"uppercase", "Alpha", domain.ErrBadRequest},
		{"bad characters", "al pha", domain.ErrBadRequest},
		{"reserved word", "new", domain.ErrBadRequest},
		{"no matching definition", "nodef", domain.ErrDefinitionNotFound},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			a := newTestApp(t)
			// "new" is a well-formed slug, so give it a definition: only the reserved-word
			// rule can reject it. Malformed slugs can't have a definition at all.
			if c.slug == "new" {
				a.addDefinition(&domain.Definition{Slug: c.slug, Name: "def", DefaultURLs: []string{"https://x.example"}})
			}
			tr := &domain.Tracker{Name: "t", URL: "https://x.example", Slug: c.slug, IsActive: true}
			err := a.trackers.AddTracker(a.ctx, tr)
			if !errors.Is(err, c.want) {
				t.Errorf("AddTracker(%q) = %v, want %v", c.slug, err, c.want)
			}
			if n := a.rowCount("trackers", ""); n != 0 {
				t.Errorf("trackers stored = %d, want 0", n)
			}
		})
	}
}

// A tracker is looked up by its exact slug; another casing is a different, unknown slug.
func TestGetTrackerIsCaseSensitive(t *testing.T) {
	a := newTestApp(t)
	a.seedTracker("alpha", true)
	if _, err := a.trackers.GetTracker(a.ctx, "ALPHA"); !errors.Is(err, domain.ErrNotFound) {
		t.Errorf("GetTracker(ALPHA) = %v, want ErrNotFound", err)
	}
}

// Deleting a tracker also removes automation actions that name it, because they live
// inside JSON where no foreign key reaches. Everything else in the automation, and
// other trackers' actions, stay.
func TestDeleteTrackerRemovesActionsNamingIt(t *testing.T) {
	a := newTestApp(t)
	gone := a.seedTracker("gone", true)
	kept := a.seedTracker("kept", true)

	trackerAction := func(slug string) domain.Action {
		return domain.Action{Type: domain.TrackerAction, Target: "buy", Payload: map[string]string{"tracker_slug": slug}}
	}
	auto := &domain.Automation{
		Name: "mixed", IsEnabled: false, CooldownSeconds: 60,
		Trigger: mustNode(t, domain.Trigger{Operator: domain.True}),
		Actions: domain.Actions{trackerAction(gone.Slug), notifyAction(), trackerAction(kept.Slug)},
	}
	if err := a.automations.AddAutomation(a.ctx, auto, []string{gone.Slug, kept.Slug}); err != nil {
		t.Fatalf("AddAutomation: %v", err)
	}

	if err := a.trackers.DeleteTracker(a.ctx, gone.Slug); err != nil {
		t.Fatalf("DeleteTracker: %v", err)
	}

	got, err := a.automationRepo.GetByAutomationID(a.ctx, auto.ID)
	if err != nil {
		t.Fatalf("automation was removed with the tracker: %v", err)
	}
	var slugs []string
	for _, act := range got.Actions {
		slugs = append(slugs, act.Payload["tracker_slug"])
	}
	if want := []string{"", kept.Slug}; !slices.Equal(slugs, want) {
		t.Errorf("remaining action tracker slugs = %q, want %q (the notification, then kept's action)", slugs, want)
	}
	if len(got.Trackers) != 1 || got.Trackers[0].TrackerSlug != kept.Slug {
		t.Errorf("linked trackers = %+v, want just %s", got.Trackers, kept.Slug)
	}
}

// An action naming several trackers in tracker_slugs loses just the deleted one, and is
// removed only once none are left.
func TestDeleteTrackerTrimsTrackerSlugs(t *testing.T) {
	a := newTestApp(t)
	one := a.seedTracker("one", true)
	two := a.seedTracker("two", true)
	a.seedTracker("other", true)

	switchAction := func(slugs string) domain.Action {
		return domain.Action{Type: domain.ProwlarrAction, Target: domain.SetTrackerActive,
			Payload: map[string]string{"tracker_slugs": slugs, "set_active": "false"}}
	}
	auto := &domain.Automation{
		Name: "lists", IsEnabled: false, CooldownSeconds: 60,
		Trigger: mustNode(t, domain.Trigger{Operator: domain.True}),
		Actions: domain.Actions{switchAction("one,two"), switchAction("other")},
	}
	if err := a.automations.AddAutomation(a.ctx, auto, []string{"other"}); err != nil {
		t.Fatalf("AddAutomation: %v", err)
	}

	lists := func() []string {
		t.Helper()
		got, err := a.automationRepo.GetByAutomationID(a.ctx, auto.ID)
		if err != nil {
			t.Fatalf("GetByAutomationID: %v", err)
		}
		var out []string
		for _, act := range got.Actions {
			out = append(out, act.Payload["tracker_slugs"])
		}
		return out
	}

	if err := a.trackers.DeleteTracker(a.ctx, one.Slug); err != nil {
		t.Fatalf("DeleteTracker(one): %v", err)
	}
	if got, want := lists(), []string{"two", "other"}; !slices.Equal(got, want) {
		t.Errorf("after deleting one, tracker_slugs = %q, want %q", got, want)
	}

	if err := a.trackers.DeleteTracker(a.ctx, two.Slug); err != nil {
		t.Fatalf("DeleteTracker(two): %v", err)
	}
	if got, want := lists(), []string{"other"}; !slices.Equal(got, want) {
		t.Errorf("after deleting two, tracker_slugs = %q, want %q", got, want)
	}
}

func TestDeleteUnknownTrackerIsNotFoundAndChangesNothing(t *testing.T) {
	a := newTestApp(t)
	tr := a.seedTracker("stay", true)
	if err := a.jobs.AddSyncJob(a.ctx, tr.Slug, domain.Source{Source: domain.APISource, Frequency: 3600}); err != nil {
		t.Fatalf("AddSyncJob: %v", err)
	}
	before := a.snapshotTables("trackers", "scheduled_jobs", "automations")

	if err := a.trackers.DeleteTracker(a.ctx, "missing"); !errors.Is(err, domain.ErrNotFound) {
		t.Errorf("DeleteTracker(missing) = %v, want ErrNotFound", err)
	}
	a.assertTablesUnchanged(before)
}

// failingUpdateAutomations makes the last step of a delete fail.
type failingUpdateAutomations struct {
	domain.AutomationRepository
}

var errUpdateFailed = errors.New("update failed")

func (failingUpdateAutomations) Update(context.Context, *domain.Automation) error {
	return errUpdateFailed
}

// The delete and its clean-up are one transaction: if cleaning up fails, the tracker,
// its rows and its jobs are all still there.
func TestDeleteTrackerRollsBackWhenCleanupFails(t *testing.T) {
	a := newTestApp(t)
	tr := a.seedTracker("gone", true)
	a.seedSource(tr.Slug, domain.APISource, 3600)
	if err := a.jobs.AddSyncJob(a.ctx, tr.Slug, domain.Source{Source: domain.APISource, Frequency: 3600}); err != nil {
		t.Fatalf("AddSyncJob: %v", err)
	}
	auto := &domain.Automation{
		Name: "names it", CooldownSeconds: 60,
		Trigger: mustNode(t, domain.Trigger{Operator: domain.True}),
		Actions: domain.Actions{{Type: domain.TrackerAction, Target: "buy", Payload: map[string]string{"tracker_slug": tr.Slug}}},
	}
	if err := a.automations.AddAutomation(a.ctx, auto, []string{tr.Slug}); err != nil {
		t.Fatalf("AddAutomation: %v", err)
	}
	before := a.snapshotTables("trackers", "tracker_sources", "scheduled_jobs", "automations", "automations_trackers")

	svc := NewTrackerService(a.trackerRepo, a.credRepo, a.registry, a.jobs, a.sourcesRepo,
		failingUpdateAutomations{a.automationRepo}, a.transactor)
	if err := svc.DeleteTracker(a.ctx, tr.Slug); !errors.Is(err, errUpdateFailed) {
		t.Fatalf("DeleteTracker = %v, want the clean-up error", err)
	}
	a.assertTablesUnchanged(before)
}

// Testing an automation against a tracker puts the slug in each action's payload under
// the key the executors read.
func TestTestAutomationInjectsTrackerSlug(t *testing.T) {
	a := newTestApp(t, withRecordingDispatcher())
	tr := a.seedTracker("alpha", true)
	auto := &domain.Automation{
		Name: "test me", CooldownSeconds: 60,
		Trigger: mustNode(t, domain.Trigger{Operator: domain.True}),
		Actions: domain.Actions{notifyAction()},
	}
	if err := a.automations.AddAutomation(a.ctx, auto, []string{tr.Slug}); err != nil {
		t.Fatalf("AddAutomation: %v", err)
	}

	if err := a.automations.TestAutomation(a.ctx, strconv.FormatInt(auto.ID, 10), tr.Slug); err != nil {
		t.Fatalf("TestAutomation: %v", err)
	}
	got := a.dispatched.Actions()
	if len(got) != 1 || got[0].Payload["tracker_slug"] != tr.Slug {
		t.Errorf("dispatched = %+v, want one action with tracker_slug %q", got, tr.Slug)
	}
}

// Sync jobs name their tracker by slug.
func TestSyncJobPayloadUsesSlug(t *testing.T) {
	a := newTestApp(t)
	tr := a.seedTracker("alpha", true)
	if err := a.jobs.AddSyncJob(a.ctx, tr.Slug, domain.Source{Source: domain.APISource, Frequency: 3600}); err != nil {
		t.Fatalf("AddSyncJob: %v", err)
	}
	jobs := a.jobsFor(tr.Slug)
	if len(jobs) != 1 {
		t.Fatalf("jobs for %s = %d, want 1", tr.Slug, len(jobs))
	}
	if _, has := jobs[0].Payload["tracker_id"]; has {
		t.Errorf("payload still carries tracker_id: %v", jobs[0].Payload)
	}
}
