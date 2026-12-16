package service

import (
	"slices"
	"strconv"
	"testing"
	"time"

	"github.com/TrackerSquared/TrackerSquared/internal/domain"
)

func (a *testApp) evaluateJobs() []*domain.Job {
	a.t.Helper()
	jobs, err := a.jobsRepo.GetJobsByCategory(a.ctx, domain.AutomationEvaluateJob)
	if err != nil {
		a.t.Fatalf("GetJobsByCategory: %v", err)
	}
	return jobs
}

// evaluateJobSlugs returns the sorted tracker slugs of every pending automation evaluate job.
func (a *testApp) evaluateJobSlugs() []string {
	a.t.Helper()
	slugs := []string{}
	for _, j := range a.evaluateJobs() {
		slugs = append(slugs, j.Payload["tracker_slug"])
	}
	slices.Sort(slugs)
	return slugs
}

func (a *testApp) clearEvaluateJobs() {
	a.t.Helper()
	if err := a.jobsRepo.DeleteByCategory(a.ctx, domain.AutomationEvaluateJob); err != nil {
		a.t.Fatalf("DeleteByCategory: %v", err)
	}
}

func (a *testApp) addTokensAutomation(cooldownSeconds int, slugs ...string) *domain.Automation {
	a.t.Helper()
	auto := &domain.Automation{Name: "tokens", IsEnabled: true, CooldownSeconds: cooldownSeconds, Trigger: mustNode(a.t, leaf(domain.Tokens, domain.Gt, "0")), Actions: domain.Actions{notifyAction()}}
	if err := a.automations.AddAutomation(a.ctx, auto, slugs); err != nil {
		a.t.Fatalf("AddAutomation: %v", err)
	}
	return auto
}

func autoID(auto *domain.Automation) string {
	return strconv.FormatInt(auto.ID, 10)
}

func TestAddAutomationQueuesEvaluationPerTracker(t *testing.T) {
	a := newTestApp(t)
	t1, t2 := a.seedTracker("one", true), a.seedTracker("two", true)

	before := time.Now().UTC().Add(-time.Second)
	auto := a.addTokensAutomation(0, t1.Slug, t2.Slug)
	after := time.Now().UTC().Add(time.Second)

	if got, want := a.evaluateJobSlugs(), []string{t1.Slug, t2.Slug}; !slices.Equal(got, want) {
		t.Fatalf("evaluate jobs for %v, want %v", got, want)
	}
	for _, j := range a.evaluateJobs() {
		if j.Payload["automation_id"] != autoID(auto) {
			t.Errorf("job %d automation_id = %q, want %q", j.ID, j.Payload["automation_id"], autoID(auto))
		}
		if j.CooldownSeconds != -1 {
			t.Errorf("job %d cooldown = %d, want -1 (one-shot)", j.ID, j.CooldownSeconds)
		}
		assertNear(t, "next_run", j.NextRun, before, after)
	}
}

// Linking trackers queues an evaluation only for trackers that were not linked already.
func TestAddTrackersLinkQueuesOnlyNewTrackers(t *testing.T) {
	a := newTestApp(t)
	t1, t2 := a.seedTracker("one", true), a.seedTracker("two", true)
	auto := a.addTokensAutomation(0, t1.Slug)
	a.clearEvaluateJobs()

	if err := a.automations.AddTrackersLink(a.ctx, autoID(auto), []string{t1.Slug, t2.Slug}); err != nil {
		t.Fatalf("AddTrackersLink: %v", err)
	}
	if got, want := a.evaluateJobSlugs(), []string{t2.Slug}; !slices.Equal(got, want) {
		t.Errorf("evaluate jobs for %v, want %v", got, want)
	}
}

func TestReplaceLinksQueuesOnlyNewTrackers(t *testing.T) {
	a := newTestApp(t)
	t1, t2, t3 := a.seedTracker("one", true), a.seedTracker("two", true), a.seedTracker("three", true)
	auto := a.addTokensAutomation(0, t1.Slug, t2.Slug)
	a.clearEvaluateJobs()

	if err := a.automations.ReplaceAutomationLinks(a.ctx, autoID(auto), []string{t2.Slug, t3.Slug}); err != nil {
		t.Fatalf("ReplaceAutomationLinks: %v", err)
	}
	if got, want := a.evaluateJobSlugs(), []string{t3.Slug}; !slices.Equal(got, want) {
		t.Errorf("evaluate jobs for %v, want %v", got, want)
	}
}

// Editing an automation re-checks every linked tracker once, replacing any pending checks.
func TestUpdateAutomationQueuesEvaluationPerTracker(t *testing.T) {
	a := newTestApp(t)
	t1, t2 := a.seedTracker("one", true), a.seedTracker("two", true)
	auto := a.addTokensAutomation(0, t1.Slug, t2.Slug)

	stored := a.storedAutomation(auto.ID)
	stored.Name = "renamed"
	if err := a.automations.UpdateAutomation(a.ctx, stored, autoID(auto)); err != nil {
		t.Fatalf("UpdateAutomation: %v", err)
	}
	if got, want := a.evaluateJobSlugs(), []string{t1.Slug, t2.Slug}; !slices.Equal(got, want) {
		t.Errorf("evaluate jobs for %v, want %v", got, want)
	}
}

func TestNoEvaluationQueuedForDisabledOrTimedAutomations(t *testing.T) {
	t.Run("disabled", func(t *testing.T) {
		a := newTestApp(t)
		t1, t2 := a.seedTracker("one", true), a.seedTracker("two", true)
		auto := &domain.Automation{Name: "off", IsEnabled: false, Trigger: mustNode(t, leaf(domain.Tokens, domain.Gt, "0")), Actions: domain.Actions{notifyAction()}}
		if err := a.automations.AddAutomation(a.ctx, auto, []string{t1.Slug}); err != nil {
			t.Fatalf("AddAutomation: %v", err)
		}
		if got := a.evaluateJobSlugs(); len(got) != 0 {
			t.Errorf("after AddAutomation: evaluate jobs for %v, want none", got)
		}
		if err := a.automations.AddTrackersLink(a.ctx, autoID(auto), []string{t2.Slug}); err != nil {
			t.Fatalf("AddTrackersLink: %v", err)
		}
		if got := a.evaluateJobSlugs(); len(got) != 0 {
			t.Errorf("after AddTrackersLink: evaluate jobs for %v, want none", got)
		}
		stored := a.storedAutomation(auto.ID)
		stored.Name = "still off"
		if err := a.automations.UpdateAutomation(a.ctx, stored, autoID(auto)); err != nil {
			t.Fatalf("UpdateAutomation: %v", err)
		}
		if got := a.evaluateJobSlugs(); len(got) != 0 {
			t.Errorf("after UpdateAutomation: evaluate jobs for %v, want none", got)
		}
	})

	t.Run("trigger time", func(t *testing.T) {
		a := newTestApp(t)
		tr := a.seedTracker("one", true)
		at := time.Now().UTC().Add(time.Hour).Format(time.RFC3339)
		a.addAutomationFor(tr.Slug, leaf(domain.TriggerTime, domain.GtEq, at), 0)
		if got := a.evaluateJobSlugs(); len(got) != 0 {
			t.Errorf("evaluate jobs for %v, want none", got)
		}
		if n := a.rowCount("scheduled_jobs", "category = ?", domain.AutomationJob); n != 1 {
			t.Errorf("automation jobs = %d, want 1", n)
		}
	})
}

func TestPendingEvaluationRemovedWithAutomationOrTracker(t *testing.T) {
	t.Run("automation deleted", func(t *testing.T) {
		a := newTestApp(t)
		t1, t2 := a.seedTracker("one", true), a.seedTracker("two", true)
		auto := a.addTokensAutomation(0, t1.Slug, t2.Slug)
		if err := a.automations.DeleteAutomation(a.ctx, autoID(auto)); err != nil {
			t.Fatalf("DeleteAutomation: %v", err)
		}
		if got := a.evaluateJobSlugs(); len(got) != 0 {
			t.Errorf("evaluate jobs for %v, want none", got)
		}
	})

	t.Run("tracker deleted", func(t *testing.T) {
		a := newTestApp(t)
		t1, t2 := a.seedTracker("one", true), a.seedTracker("two", true)
		a.addTokensAutomation(0, t1.Slug, t2.Slug)
		if err := a.trackers.DeleteTracker(a.ctx, t1.Slug); err != nil {
			t.Fatalf("DeleteTracker: %v", err)
		}
		if got, want := a.evaluateJobSlugs(), []string{t2.Slug}; !slices.Equal(got, want) {
			t.Errorf("evaluate jobs for %v, want %v", got, want)
		}
	})
}

// Decision: a newly linked automation is checked against the data already stored, on the
// next scheduler tick, and only once.
func TestLinkedAutomationFiresOnNextTick(t *testing.T) {
	a := newTestApp(t, withRecordingDispatcher())
	tr := a.seedTracker("one", true)
	a.seedPoint(evalPoint(tr.Slug))
	auto := a.addTokensAutomation(3600, tr.Slug)

	before := time.Now().UTC().Truncate(time.Second)
	a.runJobs()

	actions := a.dispatched.Actions()
	if len(actions) != 1 {
		t.Fatalf("dispatched %d, want 1", len(actions))
	}
	if actions[0].Payload["tracker_slug"] != tr.Slug {
		t.Errorf("action tracker_slug = %q, want %q", actions[0].Payload["tracker_slug"], tr.Slug)
	}
	if lt := a.storedAutomation(auto.ID).Trackers[0].LastTriggered; lt.Before(before) {
		t.Errorf("last_triggered = %v, want about now (%v)", lt, before)
	}
	if got := a.evaluateJobSlugs(); len(got) != 0 {
		t.Errorf("evaluate jobs left after running: %v, want none", got)
	}

	a.runJobs()
	if n := len(a.dispatched.Actions()); n != 1 {
		t.Errorf("after a second tick: dispatched %d in total, want 1", n)
	}
}

func TestLinkedAutomationUsesLatestPoint(t *testing.T) {
	a := newTestApp(t, withRecordingDispatcher())
	tr := a.seedTracker("one", true)
	a.seedPoint(evalPoint(tr.Slug))
	a.seedPoint(&domain.DataPoint{TrackerSlug: tr.Slug, Timestamp: baseTime.Add(time.Hour), DataSource: domain.APISource, Tokens: new(0)})
	a.addTokensAutomation(0, tr.Slug)

	a.runJobs()
	if n := len(a.dispatched.Actions()); n != 0 {
		t.Errorf("dispatched %d against the older point, want 0", n)
	}
}

func TestLinkedAutomationSkips(t *testing.T) {
	cases := []struct {
		name  string
		setup func(a *testApp) *domain.Automation
	}{
		{"tracker has no data", func(a *testApp) *domain.Automation {
			tr := a.seedTracker("one", true)
			return a.addTokensAutomation(0, tr.Slug)
		}},
		{"tracker inactive", func(a *testApp) *domain.Automation {
			tr := a.seedTracker("one", false)
			a.seedPoint(evalPoint(tr.Slug))
			return a.addTokensAutomation(0, tr.Slug)
		}},
		{"tracker unlinked before the tick", func(a *testApp) *domain.Automation {
			t1, t2 := a.seedTracker("one", true), a.seedTracker("two", true)
			a.seedPoint(evalPoint(t1.Slug))
			auto := a.addTokensAutomation(0, t1.Slug, t2.Slug)
			if err := a.automations.DeleteLink(a.ctx, autoID(auto), t1.Slug); err != nil {
				a.t.Fatalf("DeleteLink: %v", err)
			}
			return auto
		}},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			a := newTestApp(t, withRecordingDispatcher())
			auto := c.setup(a)

			a.runJobs()
			if n := len(a.dispatched.Actions()); n != 0 {
				t.Errorf("dispatched %d, want 0", n)
			}
			for _, tr := range a.storedAutomation(auto.ID).Trackers {
				if !tr.LastTriggered.IsZero() {
					t.Errorf("%s last_triggered = %v, want never", tr.TrackerSlug, tr.LastTriggered)
				}
			}
			if got := a.evaluateJobSlugs(); len(got) != 0 {
				t.Errorf("evaluate jobs left after running: %v, want none", got)
			}
		})
	}
}

// The re-check after an edit still honours the automation's cooldown.
func TestLinkedEvaluationRespectsCooldown(t *testing.T) {
	a := newTestApp(t, withRecordingDispatcher())
	tr := a.seedTracker("one", true)
	a.seedPoint(evalPoint(tr.Slug))
	auto := a.addTokensAutomation(3600, tr.Slug)
	recent := time.Now().UTC().Add(-time.Minute).Truncate(time.Second)
	if err := a.automationRepo.UpdateTrackerLastTriggered(a.ctx, auto.ID, tr.Slug, recent); err != nil {
		t.Fatalf("UpdateTrackerLastTriggered: %v", err)
	}

	stored := a.storedAutomation(auto.ID)
	stored.Name = "renamed"
	if err := a.automations.UpdateAutomation(a.ctx, stored, autoID(auto)); err != nil {
		t.Fatalf("UpdateAutomation: %v", err)
	}
	a.runJobs()

	if n := len(a.dispatched.Actions()); n != 0 {
		t.Errorf("dispatched %d inside the cooldown, want 0", n)
	}
	if lt := a.storedAutomation(auto.ID).Trackers[0].LastTriggered; !lt.Equal(recent) {
		t.Errorf("last_triggered = %v, want unchanged %v", lt, recent)
	}
}

func TestSchedulerSkipsMalformedEvaluateJobs(t *testing.T) {
	cases := []struct {
		name    string
		payload func(auto *domain.Automation, slug string) domain.JobPayload
	}{
		{"missing automation id", func(auto *domain.Automation, slug string) domain.JobPayload {
			return domain.JobPayload{"tracker_slug": slug}
		}},
		{"missing tracker slug", func(auto *domain.Automation, slug string) domain.JobPayload {
			return domain.JobPayload{"automation_id": autoID(auto)}
		}},
		{"unknown automation", func(auto *domain.Automation, slug string) domain.JobPayload {
			return domain.JobPayload{"automation_id": "999", "tracker_slug": slug}
		}},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			a := newTestApp(t, withRecordingDispatcher())
			tr := a.seedTracker("one", true)
			a.seedPoint(evalPoint(tr.Slug))
			auto := a.addTokensAutomation(0, tr.Slug)
			a.clearEvaluateJobs()
			job := a.addJob(&domain.Job{Category: domain.AutomationEvaluateJob, Payload: c.payload(auto, tr.Slug), NextRun: time.Now().UTC(), CooldownSeconds: -1})

			a.runJobs()
			if n := len(a.dispatched.Actions()); n != 0 {
				t.Errorf("dispatched %d, want 0", n)
			}
			if a.job(job.ID) != nil {
				t.Errorf("malformed job %d still scheduled, want it removed", job.ID)
			}
		})
	}
}
