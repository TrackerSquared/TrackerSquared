package service

import (
	"errors"
	"github.com/TrackerSquared/TrackerSquared/internal/domain"
	"strconv"
	"testing"
	"time"
)

// schedulerSite is a fake tracker with credentials and an enabled api source but no job;
// tests add the job they want to see run.
func (a *testApp) schedulerSite() *fakeSite {
	a.t.Helper()
	site := a.newFakeSite("sch", nil)
	a.seedCreds(domain.Credentials{TrackerSlug: site.tracker.Slug, APIKey: "key"})
	a.seedSource(site.tracker.Slug, domain.APISource, 3600)
	return site
}

func (a *testApp) addJob(job *domain.Job) *domain.Job {
	a.t.Helper()
	if job.Payload == nil {
		job.Payload = domain.JobPayload{}
	}
	if err := a.jobs.AddJob(a.ctx, job); err != nil {
		a.t.Fatalf("AddJob: %v", err)
	}
	jobs, err := a.jobs.GetJobs(a.ctx)
	if err != nil {
		a.t.Fatalf("GetJobs: %v", err)
	}
	return jobs[len(jobs)-1]
}

func (a *testApp) job(id int64) *domain.Job {
	a.t.Helper()
	jobs, err := a.jobs.GetJobs(a.ctx)
	if err != nil {
		a.t.Fatalf("GetJobs: %v", err)
	}
	for _, j := range jobs {
		if j.ID == id {
			return j
		}
	}
	return nil
}

func syncPayload(trackerSlug string, source domain.DataSource) domain.JobPayload {
	return domain.JobPayload{"tracker_slug": trackerSlug, "source": string(source)}
}

func (a *testApp) runJobs() {
	a.t.Helper()
	if err := a.scheduler.runJobs(a.ctx); err != nil {
		a.t.Fatalf("runJobs: %v", err)
	}
}

func TestSchedulerSkipsJobsNotYetDue(t *testing.T) {
	a := newTestApp(t)
	site := a.schedulerSite()
	future := time.Now().UTC().Add(time.Hour).Truncate(time.Second)
	job := a.addJob(&domain.Job{Category: domain.TrackerSync, Payload: syncPayload(site.tracker.Slug, domain.APISource), LastRun: baseTime, NextRun: future, CooldownSeconds: 3600})

	a.runJobs()
	time.Sleep(100 * time.Millisecond)

	if n := site.requests.Load(); n != 0 {
		t.Errorf("upstream requests = %d, want 0", n)
	}
	got := a.job(job.ID)
	if got == nil || !got.LastRun.Equal(baseTime) || !got.NextRun.Equal(future) {
		t.Errorf("job = %+v, want times unchanged (%v, %v)", got, baseTime, future)
	}
}

func TestSchedulerRunsDueSyncJob(t *testing.T) {
	a := newTestApp(t)
	site := a.schedulerSite()
	job := a.addJob(&domain.Job{Category: domain.TrackerSync, Payload: syncPayload(site.tracker.Slug, domain.APISource), LastRun: baseTime, NextRun: baseTime, CooldownSeconds: 7200})

	before := time.Now().UTC()
	a.runJobs()
	after := time.Now().UTC()

	if !waitFor(t, 5*time.Second, func() bool {
		return a.rowCount("data_points", "tracker_slug = ? AND source = ?", site.tracker.Slug, domain.APISource) == 1
	}) {
		t.Errorf("due sync job stored no api point")
	}
	got := a.job(job.ID)
	if got == nil {
		t.Fatalf("job was deleted")
	}
	assertNear(t, "last_run", got.LastRun, before, after)
	// Sync jobs add up to 10% of the cooldown as jitter so they do not stack.
	cooldown := 2 * time.Hour
	assertNear(t, "next_run", got.NextRun, before.Add(cooldown), after.Add(cooldown+cooldown/10))
}

func TestSchedulerDeletesOneShotJobAfterRunning(t *testing.T) {
	a := newTestApp(t)
	once := a.addJob(&domain.Job{Category: domain.TargetJob, NextRun: baseTime, CooldownSeconds: -1})
	kept := a.addJob(&domain.Job{Category: domain.TargetJob, NextRun: baseTime, CooldownSeconds: 60})

	a.runJobs()
	time.Sleep(100 * time.Millisecond) // let the target check goroutines finish before the db closes

	if a.job(once.ID) != nil {
		t.Errorf("one-shot job still scheduled after running")
	}
	if a.job(kept.ID) == nil {
		t.Errorf("repeating job was deleted")
	}
}

// Broken payloads are skipped without a panic and without touching the tracker.
func TestSchedulerSkipsMalformedSyncJobs(t *testing.T) {
	cases := map[string]func(trackerSlug string) domain.JobPayload{
		"empty payload":   func(string) domain.JobPayload { return domain.JobPayload{} },
		"missing tracker": func(string) domain.JobPayload { return domain.JobPayload{"source": "api"} },
		"missing source":  func(slug string) domain.JobPayload { return domain.JobPayload{"tracker_slug": slug} },
		"invalid source":  func(slug string) domain.JobPayload { return syncPayload(slug, "ftp") },
		"unknown tracker": func(string) domain.JobPayload { return syncPayload("missing", domain.APISource) },
		"legacy tracker_id key": func(slug string) domain.JobPayload {
			return domain.JobPayload{"tracker_id": "1", "source": "api"}
		},
	}
	for name, payload := range cases {
		t.Run(name, func(t *testing.T) {
			a := newTestApp(t)
			site := a.schedulerSite()
			a.addJob(&domain.Job{Category: domain.TrackerSync, Payload: payload(site.tracker.Slug), NextRun: baseTime, CooldownSeconds: 60})
			before := a.snapshotTables("data_points", "trackers")

			a.runJobs()
			time.Sleep(100 * time.Millisecond)

			if n := site.requests.Load(); n != 0 {
				t.Errorf("upstream requests = %d, want 0", n)
			}
			a.assertTablesUnchanged(before)
		})
	}
}

// Inactive trackers take no new data, including from their scheduled syncs.
func TestSchedulerSyncJobForInactiveTrackerWritesNothing(t *testing.T) {
	a := newTestApp(t)
	site := a.schedulerSite()
	site.tracker.IsActive = false
	if err := a.trackerRepo.Update(a.ctx, site.tracker); err != nil {
		t.Fatalf("deactivate: %v", err)
	}
	a.addJob(&domain.Job{Category: domain.TrackerSync, Payload: syncPayload(site.tracker.Slug, domain.APISource), NextRun: baseTime, CooldownSeconds: 60})
	before := a.snapshotTables("data_points", "trackers", "notifications")

	a.runJobs()
	time.Sleep(200 * time.Millisecond)

	if n := site.requests.Load(); n != 0 {
		t.Errorf("upstream requests = %d, want 0", n)
	}
	a.assertTablesUnchanged(before)
}

// B8: a scheduled automation linked to several trackers runs its action once per tracker,
// each carrying that tracker's id.
func TestSchedulerAutomationJobRunsForEachTracker(t *testing.T) {
	a := newTestApp(t, withRecordingDispatcher())
	t1, t2 := a.seedTracker("one", true), a.seedTracker("two", true)
	auto := &domain.Automation{
		Name:      "every tracker",
		IsEnabled: true,
		Trigger:   mustNode(t, domain.Trigger{Operator: domain.True}),
		Actions:   domain.Actions{{Type: domain.NotifAction, Target: domain.SendNotif, Payload: map[string]string{"title": "hi"}}},
	}
	if err := a.automations.AddAutomation(a.ctx, auto, []string{t1.Slug, t2.Slug}); err != nil {
		t.Fatalf("AddAutomation: %v", err)
	}
	if n := a.rowCount("scheduled_jobs", "category = ?", domain.AutomationJob); n != 1 {
		t.Fatalf("automation jobs = %d, want 1", n)
	}

	a.runJobs()

	got := map[string]int{}
	for _, act := range a.dispatched.Actions() {
		got[act.Payload["tracker_slug"]]++
	}
	want := map[string]int{t1.Slug: 1, t2.Slug: 1}
	if len(got) != len(want) || got[t1.Slug] != 1 || got[t2.Slug] != 1 {
		t.Errorf("B8: dispatched tracker_ids = %v, want %v", got, want)
	}

	stored, err := a.automations.GetAutomation(a.ctx, strconv.FormatInt(auto.ID, 10))
	if err != nil {
		t.Fatalf("GetAutomation: %v", err)
	}
	if p := stored.Actions[0].Payload; len(p) != 1 || p["title"] != "hi" {
		t.Errorf("B8: stored action payload = %v, want unchanged {title: hi}", p)
	}
}

// A job queued by QueueJob runs on the next tick, then goes back to its cooldown.
func TestSchedulerRunsQueuedJobOnNextTick(t *testing.T) {
	a := newTestApp(t)
	site := a.schedulerSite()
	future := time.Now().UTC().Add(time.Hour).Truncate(time.Second)
	job := a.addJob(&domain.Job{Category: domain.TrackerSync, Payload: syncPayload(site.tracker.Slug, domain.APISource), LastRun: baseTime, NextRun: future, CooldownSeconds: 7200})

	if err := a.jobs.QueueJob(a.ctx, job.ID); err != nil {
		t.Fatalf("QueueJob: %v", err)
	}
	before := time.Now().UTC()
	a.runJobs()
	after := time.Now().UTC()

	if !waitFor(t, 5*time.Second, func() bool {
		return a.rowCount("data_points", "tracker_slug = ? AND source = ?", site.tracker.Slug, domain.APISource) == 1
	}) {
		t.Errorf("queued sync job stored no api point")
	}
	got := a.job(job.ID)
	if got == nil {
		t.Fatalf("job was deleted")
	}
	assertNear(t, "last_run", got.LastRun, before, after)
	cooldown := 2 * time.Hour
	assertNear(t, "next_run", got.NextRun, before.Add(cooldown), after.Add(cooldown+cooldown/10))
}

func TestQueueJobMissingIsNotFound(t *testing.T) {
	a := newTestApp(t)
	if err := a.jobs.QueueJob(a.ctx, 99999); !errors.Is(err, domain.ErrNotFound) {
		t.Errorf("err = %v, want ErrNotFound", err)
	}
}
