package repository

import (
	"context"
	"errors"
	"github.com/TrackerSquared/TrackerSquared/internal/domain"
	"maps"
	"testing"
	"time"
)

func newJobsRepo(t *testing.T) (*JobsRepository, context.Context) {
	t.Helper()
	return NewJobsRepository(newTestDB(t)), context.Background()
}

func mustGetJobs(t *testing.T, repo *JobsRepository) []*domain.Job {
	t.Helper()
	jobs, err := repo.GetJobs(context.Background())
	if err != nil {
		t.Fatalf("GetJobs: %v", err)
	}
	return jobs
}

// Times are stored at second precision in UTC whatever zone the caller used.
func TestJobsCreateRoundTrips(t *testing.T) {
	repo, ctx := newJobsRepo(t)
	plusOne := time.FixedZone("+1", 3600)
	job := &domain.Job{
		Category:        domain.TrackerSync,
		Payload:         domain.JobPayload{"tracker_slug": "7", "source": "api"},
		LastRun:         baseTime.In(plusOne).Add(500 * time.Millisecond),
		NextRun:         baseTime.Add(time.Hour).In(plusOne),
		CooldownSeconds: 3600,
	}
	if err := repo.Create(ctx, job); err != nil {
		t.Fatalf("Create: %v", err)
	}

	jobs := mustGetJobs(t, repo)
	if len(jobs) != 1 {
		t.Fatalf("jobs = %d, want 1", len(jobs))
	}
	got := jobs[0]
	if got.ID == 0 {
		t.Errorf("id not set")
	}
	if got.Category != job.Category || got.CooldownSeconds != job.CooldownSeconds {
		t.Errorf("category/cooldown = %s/%d, want %s/%d", got.Category, got.CooldownSeconds, job.Category, job.CooldownSeconds)
	}
	if !maps.Equal(got.Payload, job.Payload) {
		t.Errorf("payload = %v, want %v", got.Payload, job.Payload)
	}
	if !got.LastRun.Equal(baseTime) {
		t.Errorf("last_run = %v, want %v", got.LastRun, baseTime)
	}
	if !got.NextRun.Equal(baseTime.Add(time.Hour)) {
		t.Errorf("next_run = %v, want %v", got.NextRun, baseTime.Add(time.Hour))
	}
}

func TestJobsUpdateRunTimes(t *testing.T) {
	repo, ctx := newJobsRepo(t)
	for range 2 {
		if err := repo.Create(ctx, &domain.Job{Category: domain.TargetJob, Payload: domain.JobPayload{}, LastRun: baseTime, NextRun: baseTime, CooldownSeconds: 60}); err != nil {
			t.Fatalf("Create: %v", err)
		}
	}
	jobs := mustGetJobs(t, repo)
	target := jobs[0]

	last, next := baseTime.Add(2*time.Hour), baseTime.Add(3*time.Hour)
	if err := repo.UpdateRunTimes(ctx, target.ID, last, next); err != nil {
		t.Fatalf("UpdateRunTimes: %v", err)
	}
	for _, j := range mustGetJobs(t, repo) {
		wantLast, wantNext := baseTime, baseTime
		if j.ID == target.ID {
			wantLast, wantNext = last, next
		}
		if !j.LastRun.Equal(wantLast) || !j.NextRun.Equal(wantNext) {
			t.Errorf("job %d times = %v/%v, want %v/%v", j.ID, j.LastRun, j.NextRun, wantLast, wantNext)
		}
	}
}

// B20: Update writes times without converting to UTC, so a non-UTC time comes back shifted.
func TestJobsUpdateStoresUTC(t *testing.T) {
	repo, ctx := newJobsRepo(t)
	if err := repo.Create(ctx, &domain.Job{Category: domain.TargetJob, Payload: domain.JobPayload{}, LastRun: baseTime, NextRun: baseTime, CooldownSeconds: 60}); err != nil {
		t.Fatalf("Create: %v", err)
	}
	job := mustGetJobs(t, repo)[0]
	plusOne := time.FixedZone("+1", 3600)
	job.LastRun = baseTime.Add(time.Hour).In(plusOne)
	job.NextRun = baseTime.Add(2 * time.Hour).In(plusOne)
	job.CooldownSeconds = 120
	job.Payload = domain.JobPayload{"k": "v"}
	if err := repo.Update(ctx, job); err != nil {
		t.Fatalf("Update: %v", err)
	}

	got := mustGetJobs(t, repo)[0]
	if !got.LastRun.Equal(baseTime.Add(time.Hour)) || !got.NextRun.Equal(baseTime.Add(2*time.Hour)) {
		t.Errorf("B20: times = %v/%v, want %v/%v", got.LastRun, got.NextRun, baseTime.Add(time.Hour), baseTime.Add(2*time.Hour))
	}
	if got.CooldownSeconds != 120 || got.Payload["k"] != "v" {
		t.Errorf("cooldown/payload = %d/%v, want 120/{k:v}", got.CooldownSeconds, got.Payload)
	}
}

func TestJobsDeleteRemovesOnlyThatJob(t *testing.T) {
	repo, ctx := newJobsRepo(t)
	for range 2 {
		if err := repo.Create(ctx, &domain.Job{Category: domain.TargetJob, Payload: domain.JobPayload{}, LastRun: baseTime, NextRun: baseTime, CooldownSeconds: 60}); err != nil {
			t.Fatalf("Create: %v", err)
		}
	}
	jobs := mustGetJobs(t, repo)
	if err := repo.Delete(ctx, jobs[0].ID); err != nil {
		t.Fatalf("Delete: %v", err)
	}
	left := mustGetJobs(t, repo)
	if len(left) != 1 || left[0].ID != jobs[1].ID {
		t.Errorf("remaining jobs = %v, want only %d", left, jobs[1].ID)
	}
}

func TestJobsGetJobsByCategory(t *testing.T) {
	repo, ctx := newJobsRepo(t)
	for _, j := range []*domain.Job{
		{Category: domain.TargetJob, Payload: domain.JobPayload{}, LastRun: baseTime, NextRun: baseTime},
		{Category: domain.VersionJob, Payload: domain.JobPayload{}, LastRun: baseTime, NextRun: baseTime},
		{Category: domain.TargetJob, Payload: domain.JobPayload{}, LastRun: baseTime, NextRun: baseTime},
	} {
		if err := repo.Create(ctx, j); err != nil {
			t.Fatalf("Create: %v", err)
		}
	}

	got, err := repo.GetJobsByCategory(ctx, domain.TargetJob)
	if err != nil {
		t.Fatalf("GetJobsByCategory: %v", err)
	}
	if len(got) != 2 {
		t.Fatalf("target jobs = %d, want 2", len(got))
	}
	for _, j := range got {
		if j.Category != domain.TargetJob {
			t.Errorf("job %d category = %s, want %s", j.ID, j.Category, domain.TargetJob)
		}
	}

	none, err := repo.GetJobsByCategory(ctx, domain.AutomationJob)
	if err != nil {
		t.Fatalf("GetJobsByCategory with no matches: %v, want an empty list", err)
	}
	if len(none) != 0 {
		t.Errorf("automation jobs = %d, want 0", len(none))
	}

	if all := mustGetJobs(t, repo); len(all) != 3 {
		t.Errorf("GetJobs = %d jobs, want all 3", len(all))
	}
}

func TestJobsUpdateNextRunChangesOnlyThatJobsNextRun(t *testing.T) {
	repo, ctx := newJobsRepo(t)
	for range 2 {
		if err := repo.Create(ctx, &domain.Job{Category: domain.TargetJob, Payload: domain.JobPayload{}, LastRun: baseTime, NextRun: baseTime, CooldownSeconds: 60}); err != nil {
			t.Fatalf("Create: %v", err)
		}
	}
	target := mustGetJobs(t, repo)[0]

	next := baseTime.Add(3 * time.Hour).In(time.FixedZone("+1", 3600))
	if err := repo.UpdateNextRun(ctx, target.ID, next); err != nil {
		t.Fatalf("UpdateNextRun: %v", err)
	}
	for _, j := range mustGetJobs(t, repo) {
		wantNext := baseTime
		if j.ID == target.ID {
			wantNext = baseTime.Add(3 * time.Hour)
		}
		if !j.LastRun.Equal(baseTime) || !j.NextRun.Equal(wantNext) {
			t.Errorf("job %d times = %v/%v, want %v/%v", j.ID, j.LastRun, j.NextRun, baseTime, wantNext)
		}
		if j.CooldownSeconds != 60 || j.Category != domain.TargetJob {
			t.Errorf("job %d category/cooldown = %s/%d, want %s/60", j.ID, j.Category, j.CooldownSeconds, domain.TargetJob)
		}
	}
}

func TestJobsUpdateNextRunMissingIsNotFound(t *testing.T) {
	repo, ctx := newJobsRepo(t)
	if err := repo.UpdateNextRun(ctx, 99, baseTime); !errors.Is(err, domain.ErrNotFound) {
		t.Errorf("err = %v, want ErrNotFound", err)
	}
}

// Asking for the time a job already has still finds the job.
func TestJobsUpdateNextRunToSameTimeIsNotNotFound(t *testing.T) {
	repo, ctx := newJobsRepo(t)
	if err := repo.Create(ctx, &domain.Job{Category: domain.TargetJob, Payload: domain.JobPayload{}, LastRun: baseTime, NextRun: baseTime, CooldownSeconds: 60}); err != nil {
		t.Fatalf("Create: %v", err)
	}
	job := mustGetJobs(t, repo)[0]
	if err := repo.UpdateNextRun(ctx, job.ID, baseTime); err != nil {
		t.Errorf("UpdateNextRun to the same time: %v", err)
	}
}
