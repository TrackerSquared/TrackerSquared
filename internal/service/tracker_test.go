package service

import (
	"github.com/TrackerSquared/TrackerSquared/internal/domain"
	"strconv"
	"testing"
)

// Deleting a tracker takes its sync jobs with it and nothing else.
func TestDeleteTrackerRemovesOnlyItsSyncJobs(t *testing.T) {
	a := newTestApp(t)
	gone := a.seedTracker("gone", true)
	kept := a.seedTracker("kept", true)
	for _, id := range []int64{gone.ID, kept.ID} {
		for _, src := range []domain.DataSource{domain.APISource, domain.QuiSource} {
			if err := a.jobs.AddSyncJob(a.ctx, id, domain.Source{Source: src, Frequency: 3600}); err != nil {
				t.Fatalf("AddSyncJob: %v", err)
			}
		}
	}
	others := []*domain.Job{
		{Category: domain.AutomationJob, Payload: domain.JobPayload{"automation_id": "1"}, NextRun: baseTime, CooldownSeconds: 60},
		{Category: domain.TargetJob, Payload: domain.JobPayload{}, NextRun: baseTime, CooldownSeconds: 60},
	}
	for _, j := range others {
		if err := a.jobs.AddJob(a.ctx, j); err != nil {
			t.Fatalf("AddJob: %v", err)
		}
	}

	if err := a.trackers.DeleteTracker(a.ctx, strconv.FormatInt(gone.ID, 10)); err != nil {
		t.Fatalf("DeleteTracker: %v", err)
	}

	if jobs := a.jobsFor(gone.ID); len(jobs) != 0 {
		t.Errorf("deleted tracker still has %d jobs", len(jobs))
	}
	if jobs := a.jobsFor(kept.ID); len(jobs) != 2 {
		t.Errorf("other tracker has %d jobs, want 2", len(jobs))
	}
	if n := a.rowCount("scheduled_jobs", "category IN (?, ?)", domain.AutomationJob, domain.TargetJob); n != 2 {
		t.Errorf("automation/target jobs = %d, want 2", n)
	}
}
