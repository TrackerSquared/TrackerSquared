package service

import (
	"github.com/TrackerSquared/TrackerSquared/internal/domain"
	"github.com/TrackerSquared/TrackerSquared/internal/platform/units"
	"testing"
	"time"
)

// syncJobs returns this tracker's tracker_sync jobs keyed by source.
func (a *testApp) syncJobs(trackerSlug string) map[domain.DataSource]*domain.Job {
	a.t.Helper()
	out := map[domain.DataSource]*domain.Job{}
	for _, j := range a.jobsFor(trackerSlug) {
		if j.Category != domain.TrackerSync {
			continue
		}
		src := domain.DataSource(j.Payload["source"])
		if _, dup := out[src]; dup {
			a.t.Errorf("tracker %s has more than one %s sync job", trackerSlug, src)
		}
		out[src] = j
	}
	return out
}

// assertNear checks got is within [before, after], for times the code takes from time.Now().
func assertNear(t *testing.T, what string, got, before, after time.Time) {
	t.Helper()
	before, after = before.Truncate(time.Second), after.Add(time.Second)
	if got.Before(before) || got.After(after) {
		t.Errorf("%s = %v, want between %v and %v", what, got, before, after)
	}
}

func TestAddSyncJob(t *testing.T) {
	cases := []struct {
		name         string
		source       domain.DataSource
		frequency    int64
		wantJob      bool
		wantCooldown int64
	}{
		{"below minimum is clamped", domain.APISource, 600, true, 3600},
		{"above minimum is kept", domain.APISource, 7200, true, 7200},
		{"qui is scheduled too", domain.QuiSource, 600, true, 3600},
		{"userscript is never scheduled", domain.UserscriptSource, 7200, false, 0},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			a := newTestApp(t)
			tr := a.seedTracker("job", true)
			before := time.Now().UTC()
			if err := a.jobs.AddSyncJob(a.ctx, tr.Slug, domain.Source{Source: c.source, Frequency: units.Duration(c.frequency)}); err != nil {
				t.Fatalf("AddSyncJob: %v", err)
			}
			jobs := a.syncJobs(tr.Slug)
			job, ok := jobs[c.source]
			if !c.wantJob {
				if len(jobs) != 0 {
					t.Errorf("jobs = %v, want none", jobs)
				}
				return
			}
			if !ok || len(jobs) != 1 {
				t.Fatalf("jobs = %v, want one %s job", jobs, c.source)
			}
			if job.CooldownSeconds != c.wantCooldown {
				t.Errorf("cooldown = %d, want %d", job.CooldownSeconds, c.wantCooldown)
			}
			if job.Payload["tracker_slug"] != tr.Slug {
				t.Errorf("payload tracker_slug = %q, want %q", job.Payload["tracker_slug"], tr.Slug)
			}
			// Never synced: due straight away.
			assertNear(t, "next_run", job.NextRun, before, time.Now().UTC())
		})
	}
}

func TestAddSyncJobAfterPreviousSync(t *testing.T) {
	a := newTestApp(t)
	tr := a.seedTracker("job", true)
	last := baseTime
	if err := a.jobs.AddSyncJob(a.ctx, tr.Slug, domain.Source{Source: domain.APISource, Frequency: 600, LastSync: &last}); err != nil {
		t.Fatalf("AddSyncJob: %v", err)
	}
	job := a.syncJobs(tr.Slug)[domain.APISource]
	if job == nil {
		t.Fatalf("no api job")
	}
	if !job.LastRun.Equal(last) {
		t.Errorf("last_run = %v, want %v", job.LastRun, last)
	}
	// next run uses the effective (clamped) cadence, not the configured 600s
	if want := last.Add(time.Hour); !job.NextRun.Equal(want) {
		t.Errorf("next_run = %v, want %v", job.NextRun, want)
	}
}

func TestSetupSyncJobs(t *testing.T) {
	a := newTestApp(t)
	t1, t2 := a.seedTracker("one", true), a.seedTracker("two", true)

	// stale state: a sync job for a source that is no longer configured, plus non-sync jobs
	if err := a.jobs.AddSyncJob(a.ctx, t1.Slug, domain.Source{Source: domain.QuiSource, Frequency: 3600}); err != nil {
		t.Fatalf("AddSyncJob: %v", err)
	}
	for _, j := range []*domain.Job{
		{Category: domain.AutomationJob, Payload: domain.JobPayload{"automation_id": "1"}, NextRun: baseTime, CooldownSeconds: 60},
		{Category: domain.TargetJob, Payload: domain.JobPayload{}, NextRun: baseTime, CooldownSeconds: 60},
	} {
		if err := a.jobs.AddJob(a.ctx, j); err != nil {
			t.Fatalf("AddJob: %v", err)
		}
	}

	last := baseTime
	err := a.jobs.SetupSyncJobs(a.ctx, map[string][]*domain.Source{
		t1.Slug: {{Source: domain.APISource, Frequency: 7200, LastSync: &last}, {Source: domain.UserscriptSource, Frequency: 3600}},
		t2.Slug: {{Source: domain.QuiSource, Frequency: 600}},
	})
	if err != nil {
		t.Fatalf("SetupSyncJobs: %v", err)
	}

	j1 := a.syncJobs(t1.Slug)
	if len(j1) != 1 || j1[domain.APISource] == nil {
		t.Fatalf("t1 sync jobs = %v, want only api", j1)
	}
	if want := last.Add(2 * time.Hour); !j1[domain.APISource].NextRun.Equal(want) {
		t.Errorf("t1 api next_run = %v, want %v", j1[domain.APISource].NextRun, want)
	}
	j2 := a.syncJobs(t2.Slug)
	if len(j2) != 1 || j2[domain.QuiSource] == nil || j2[domain.QuiSource].CooldownSeconds != 3600 {
		t.Errorf("t2 sync jobs = %v, want one qui job with cooldown 3600", j2)
	}
	if n := a.rowCount("scheduled_jobs", "category IN (?, ?)", domain.AutomationJob, domain.TargetJob); n != 2 {
		t.Errorf("automation/target jobs = %d, want 2 (kept)", n)
	}
	if n := a.rowCount("scheduled_jobs", "category = ?", domain.TrackerSync); n != 2 {
		t.Errorf("sync jobs = %d, want 2", n)
	}
}

func TestRemoveSyncJobRemovesOnlyThatPair(t *testing.T) {
	a := newTestApp(t)
	t1, t2 := a.seedTracker("one", true), a.seedTracker("two", true)
	for _, id := range []string{t1.Slug, t2.Slug} {
		for _, src := range []domain.DataSource{domain.APISource, domain.QuiSource} {
			if err := a.jobs.AddSyncJob(a.ctx, id, domain.Source{Source: src, Frequency: 3600}); err != nil {
				t.Fatalf("AddSyncJob: %v", err)
			}
		}
	}

	if err := a.jobs.RemoveSyncJob(a.ctx, t1.Slug, domain.APISource); err != nil {
		t.Fatalf("RemoveSyncJob: %v", err)
	}
	if j := a.syncJobs(t1.Slug); len(j) != 1 || j[domain.QuiSource] == nil {
		t.Errorf("t1 jobs = %v, want only qui", j)
	}
	if j := a.syncJobs(t2.Slug); len(j) != 2 {
		t.Errorf("t2 jobs = %v, want both", j)
	}
}

func TestRemoveTrackerSyncJobs(t *testing.T) {
	a := newTestApp(t)
	t1, t2 := a.seedTracker("one", true), a.seedTracker("two", true)
	for _, id := range []string{t1.Slug, t2.Slug} {
		if err := a.jobs.AddSyncJob(a.ctx, id, domain.Source{Source: domain.APISource, Frequency: 3600}); err != nil {
			t.Fatalf("AddSyncJob: %v", err)
		}
	}
	if err := a.jobs.RemoveTrackerSyncJobs(a.ctx, t1.Slug); err != nil {
		t.Fatalf("RemoveTrackerSyncJobs: %v", err)
	}
	if j := a.syncJobs(t1.Slug); len(j) != 0 {
		t.Errorf("t1 jobs = %v, want none", j)
	}
	if j := a.syncJobs(t2.Slug); len(j) != 1 {
		t.Errorf("t2 jobs = %v, want 1", j)
	}
}

// SetupTargetJob leaves exactly one hourly target job that is due now, however many times
// it runs, and leaves other jobs alone.
func TestSetupTargetJob(t *testing.T) {
	a := newTestApp(t)
	if err := a.jobs.AddJob(a.ctx, &domain.Job{Category: domain.AutomationJob, Payload: domain.JobPayload{"automation_id": "1"}, NextRun: baseTime, CooldownSeconds: 60}); err != nil {
		t.Fatalf("AddJob: %v", err)
	}
	for i := range 2 {
		before := time.Now().UTC()
		if err := a.jobs.SetupTargetJob(a.ctx); err != nil {
			t.Fatalf("SetupTargetJob (call %d): %v", i+1, err)
		}
		jobs, err := a.jobs.GetJobs(a.ctx)
		if err != nil {
			t.Fatalf("GetJobs: %v", err)
		}
		var targetJobs []*domain.Job
		for _, j := range jobs {
			if j.Category == domain.TargetJob {
				targetJobs = append(targetJobs, j)
			}
		}
		if len(targetJobs) != 1 {
			t.Fatalf("call %d: target jobs = %d, want 1", i+1, len(targetJobs))
		}
		if targetJobs[0].CooldownSeconds != 3600 {
			t.Errorf("call %d: target job cooldown = %d, want 3600", i+1, targetJobs[0].CooldownSeconds)
		}
		assertNear(t, "target job next_run", targetJobs[0].NextRun, before, time.Now().UTC())
	}
	if n := a.rowCount("scheduled_jobs", "category = ?", domain.AutomationJob); n != 1 {
		t.Errorf("automation jobs = %d, want 1 (kept)", n)
	}
}

func (a *testApp) versionJobs() []*domain.Job {
	a.t.Helper()
	jobs, err := a.jobs.GetJobs(a.ctx)
	if err != nil {
		a.t.Fatalf("GetJobs: %v", err)
	}
	var out []*domain.Job
	for _, j := range jobs {
		if j.Category == domain.VersionJob {
			out = append(out, j)
		}
	}
	return out
}

// Jobs persist across restarts, so setting up again must not add another.
func TestSetupSystemJobsKeepsOneVersionJob(t *testing.T) {
	a := newTestApp(t)
	a.addJob(&domain.Job{Category: domain.TargetJob, NextRun: baseTime, CooldownSeconds: 60})

	for i := range 3 {
		if err := a.jobs.SetupSystemJobs(a.ctx, true); err != nil {
			t.Fatalf("SetupSystemJobs (call %d): %v", i+1, err)
		}
		if n := len(a.versionJobs()); n != 1 {
			t.Fatalf("call %d: version jobs = %d, want 1", i+1, n)
		}
	}
	if n := a.rowCount("scheduled_jobs", "category = ?", domain.TargetJob); n != 1 {
		t.Errorf("target jobs = %d, want 1 (kept)", n)
	}
}

// Duplicates left by an older build are collapsed to one.
func TestSetupSystemJobsRemovesDuplicates(t *testing.T) {
	a := newTestApp(t)
	for range 3 {
		a.addJob(&domain.Job{Category: domain.VersionJob, NextRun: baseTime})
	}

	if err := a.jobs.SetupSystemJobs(a.ctx, true); err != nil {
		t.Fatalf("SetupSystemJobs: %v", err)
	}
	if n := len(a.versionJobs()); n != 1 {
		t.Errorf("version jobs = %d, want 1", n)
	}
}

// With update checks off there is nothing to schedule, so any version job is
// removed and none is added. Other jobs are left alone.
func TestSetupSystemJobsOffRemovesVersionJobs(t *testing.T) {
	a := newTestApp(t)
	a.addJob(&domain.Job{Category: domain.TargetJob, NextRun: baseTime, CooldownSeconds: 60})
	for range 2 {
		a.addJob(&domain.Job{Category: domain.VersionJob, NextRun: baseTime})
	}

	if err := a.jobs.SetupSystemJobs(a.ctx, false); err != nil {
		t.Fatalf("SetupSystemJobs: %v", err)
	}
	if n := len(a.versionJobs()); n != 0 {
		t.Errorf("version jobs = %d, want 0", n)
	}
	if n := a.rowCount("scheduled_jobs", "category = ?", domain.TargetJob); n != 1 {
		t.Errorf("target jobs = %d, want 1 (kept)", n)
	}
}

// Switching update checks on adds the version job; switching them off removes it.
func TestJobsOnSettingChangeFollowsCheckForUpdates(t *testing.T) {
	a := newTestApp(t)
	off := domain.NewGeneralSettings()
	off.CheckForUpdates = false
	on := domain.NewGeneralSettings()
	on.CheckForUpdates = true

	a.jobs.OnSettingChange(a.ctx, off, on)
	if n := len(a.versionJobs()); n != 1 {
		t.Fatalf("after switching on: version jobs = %d, want 1", n)
	}

	a.jobs.OnSettingChange(a.ctx, on, off)
	if n := len(a.versionJobs()); n != 0 {
		t.Errorf("after switching off: version jobs = %d, want 0", n)
	}
}

// A change to another setting leaves the version job as it is.
func TestJobsOnSettingChangeIgnoresOtherSettings(t *testing.T) {
	a := newTestApp(t)
	if err := a.jobs.SetupSystemJobs(a.ctx, true); err != nil {
		t.Fatalf("SetupSystemJobs: %v", err)
	}
	before := a.versionJobs()

	oldSettings := domain.NewGeneralSettings()
	newSettings := domain.NewGeneralSettings()
	newSettings.APIFailureCountWarning = oldSettings.APIFailureCountWarning + 1
	a.jobs.OnSettingChange(a.ctx, oldSettings, newSettings)

	after := a.versionJobs()
	if len(after) != 1 || after[0].ID != before[0].ID {
		t.Errorf("version jobs = %v, want the same job %d", after, before[0].ID)
	}
}
