package app

import (
	"fmt"
	"net/http"
	"testing"
	"time"

	"github.com/TrackerSquared/TrackerSquared/internal/domain"
)

func (e *testEnv) seedJob(nextRun time.Time) *domain.Job {
	e.t.Helper()
	job := &domain.Job{Category: domain.TargetJob, Payload: domain.JobPayload{}, LastRun: nextRun.Add(-time.Hour), NextRun: nextRun, CooldownSeconds: 3600}
	if err := e.jobsRepo.Create(e.ctx, job); err != nil {
		e.t.Fatalf("Create job: %v", err)
	}
	jobs, err := e.jobsRepo.GetJobs(e.ctx)
	if err != nil {
		e.t.Fatalf("GetJobs: %v", err)
	}
	return jobs[len(jobs)-1]
}

func (e *testEnv) mustJob(id int64) *domain.Job {
	e.t.Helper()
	jobs, err := e.jobsRepo.GetJobs(e.ctx)
	if err != nil {
		e.t.Fatalf("GetJobs: %v", err)
	}
	for _, j := range jobs {
		if j.ID == id {
			return j
		}
	}
	e.t.Fatalf("job %d not found", id)
	return nil
}

// Queueing a job makes it due now, so the next scheduler tick runs it. Nothing else about it changes.
func TestJobsQueueMakesJobDue(t *testing.T) {
	e := newTestEnv(t)
	future := time.Now().UTC().Add(24 * time.Hour).Truncate(time.Second)
	job := e.seedJob(future)

	before := time.Now().UTC().Truncate(time.Second)
	rec := e.do(http.MethodPost, fmt.Sprintf("/api/jobs/%d/run", job.ID), nil)
	after := time.Now().UTC()
	assertStatus(t, rec, http.StatusAccepted)

	got := e.mustJob(job.ID)
	if got.NextRun.Before(before) || got.NextRun.After(after) {
		t.Errorf("next_run = %v, want between %v and %v", got.NextRun, before, after)
	}
	if !got.LastRun.Equal(job.LastRun) || got.CooldownSeconds != job.CooldownSeconds || got.Category != job.Category {
		t.Errorf("job = %+v, want only next_run changed from %+v", got, job)
	}
}

// Queueing a job that is already due keeps it due.
func TestJobsQueueAlreadyDueJob(t *testing.T) {
	e := newTestEnv(t)
	job := e.seedJob(time.Now().UTC().Add(-time.Hour).Truncate(time.Second))

	assertStatus(t, e.do(http.MethodPost, fmt.Sprintf("/api/jobs/%d/run", job.ID), nil), http.StatusAccepted)
	if got := e.mustJob(job.ID); got.NextRun.After(time.Now().UTC()) {
		t.Errorf("next_run = %v, want due now", got.NextRun)
	}
}

func TestJobsQueueMissingJobIsNotFound(t *testing.T) {
	e := newTestEnv(t)
	before := e.snapshotTables("scheduled_jobs")
	assertStatus(t, e.do(http.MethodPost, "/api/jobs/99999/run", nil), http.StatusNotFound)
	e.assertTablesUnchanged(before)
}

func TestJobsQueueBadIDIsBadRequest(t *testing.T) {
	for _, id := range []string{"abc", "1.5", "99999999999999999999"} {
		t.Run(id, func(t *testing.T) {
			e := newTestEnv(t)
			before := e.snapshotTables("scheduled_jobs")
			assertStatus(t, e.do(http.MethodPost, "/api/jobs/"+id+"/run", nil), http.StatusBadRequest)
			e.assertTablesUnchanged(before)
		})
	}
}

// Queueing a job is a write: a jobs:read key can list jobs but not run them.
func TestJobsQueueNeedsWriteScope(t *testing.T) {
	e := newKeysEnv(t)
	future := time.Now().UTC().Add(24 * time.Hour).Truncate(time.Second)
	job := e.seedJob(future)
	path := fmt.Sprintf("/api/jobs/%d/run", job.ID)

	_, readKey := e.mustKey(domain.JobsReadScope)
	assertStatus(t, e.doWithKey(readKey, http.MethodGet, "/api/jobs", nil), http.StatusOK)
	assertStatus(t, e.doWithKey(readKey, http.MethodPost, path, nil), http.StatusForbidden)
	if got := e.mustJob(job.ID); !got.NextRun.Equal(future) {
		t.Errorf("read key changed next_run to %v, want %v", got.NextRun, future)
	}

	_, writeKey := e.mustKey(domain.JobsWriteScope)
	assertStatus(t, e.doWithKey(writeKey, http.MethodPost, path, nil), http.StatusAccepted)
	if got := e.mustJob(job.ID); !got.NextRun.Before(future) {
		t.Errorf("write key left next_run at %v, want now", got.NextRun)
	}
}

func TestJobsWriteScopeCanBeGivenToAKey(t *testing.T) {
	e := newKeysEnv(t)
	rec := e.withSession(http.MethodPost, "/api/auth/keys", map[string]any{"name": "jobs", "scopes": []string{string(domain.JobsWriteScope)}})
	assertStatus(t, rec, http.StatusCreated)
}
