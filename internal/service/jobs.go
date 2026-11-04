package service

import (
	"context"
	"github.com/TrackerSquared/TrackerSquared/internal/domain"
	"log/slog"
	"strconv"
	"time"
)

type JobsService struct {
	jobsRepo         domain.JobsRepository
	minSyncFrequency time.Duration
}

func NewJobsService(
	jobsRepo domain.JobsRepository,
	minSyncFrequency time.Duration,
) *JobsService {
	return &JobsService{
		jobsRepo:         jobsRepo,
		minSyncFrequency: minSyncFrequency,
	}
}

func (s *JobsService) GetJobs(ctx context.Context) ([]*domain.Job, error) {
	return s.jobsRepo.GetJobs(ctx)
}

func (s *JobsService) AddJob(ctx context.Context, job *domain.Job) error {
	return s.jobsRepo.Create(ctx, job)
}

func (s *JobsService) JobRun(ctx context.Context, jobID int64) error {
	now := time.Now().UTC()
	return s.jobsRepo.UpdateRunTimes(ctx, jobID, now, now)
}

func (s *JobsService) UpdateRunTime(ctx context.Context, id int64, lastRun time.Time, nextRun time.Time) error {
	return s.jobsRepo.UpdateRunTimes(ctx, id, lastRun, nextRun)
}

func (s *JobsService) Remove(ctx context.Context, id int64) error {
	return s.jobsRepo.Delete(ctx, id)
}

func (s *JobsService) RemoveUsingPayload(ctx context.Context, key string, value string) error {
	jobs, err := s.jobsRepo.GetJobs(ctx)
	if err != nil {
		return err
	}
	for _, j := range jobs {
		if v, isOk := j.Payload[key]; isOk && v == value {
			s.jobsRepo.Delete(ctx, j.ID)
		}
	}
	return nil
}

func (s *JobsService) SetupSyncJobs(ctx context.Context, allSources map[int64][]*domain.Source) error {
	jobs, err := s.jobsRepo.GetJobs(ctx)
	if err != nil {
		return err
	}
	for _, j := range jobs {
		if j.Category == domain.TrackerSync {
			s.Remove(ctx, j.ID)
		}
	}

	for tID, sources := range allSources {
		for _, source := range sources {
			err := s.AddSyncJob(ctx, tID, *source)
			if err != nil {
				slog.Warn("failed to add sync job", "tracker_id", tID, "error", err)
			}
		}
	}
	return nil
}

func (s *JobsService) AddSyncJob(ctx context.Context, trackerID int64, source domain.Source) error {
	if source.Source != domain.APISource && source.Source != domain.QuiSource {
		return nil
	}
	cooldownSeconds := int64(source.Frequency)
	minSeconds := int64(s.minSyncFrequency.Seconds())
	if minSeconds > 0 && cooldownSeconds < minSeconds {
		cooldownSeconds = minSeconds
	}
	var lastSync, nextSync time.Time
	if source.LastSync != nil {
		lastSync = *source.LastSync
		nextSync = lastSync.Add(time.Duration(cooldownSeconds) * time.Second)
	} else {
		nextSync = time.Now().UTC()
	}
	return s.AddJob(ctx, &domain.Job{
		Category: domain.TrackerSync,
		Payload: domain.JobPayload{
			"tracker_id": strconv.FormatInt(trackerID, 10),
			"source":     string(source.Source),
		},
		LastRun:         lastSync,
		NextRun:         nextSync,
		CooldownSeconds: cooldownSeconds,
	})
}

func (s *JobsService) RemoveSyncJob(ctx context.Context, trackerID int64, source domain.DataSource) error {
	jobs, err := s.GetJobs(ctx)
	if err != nil {
		return err
	}
	trackerIDStr := strconv.FormatInt(trackerID, 10)
	for _, j := range jobs {
		if j.Category == domain.TrackerSync {
			if v, isOk := j.Payload["tracker_id"]; !isOk || v != trackerIDStr {
				continue
			}
			if v, isOk := j.Payload["source"]; !isOk || v != string(source) {
				continue
			}
			s.jobsRepo.Delete(ctx, j.ID)
		}
	}
	return nil
}

func (s *JobsService) RemoveTrackerSyncJobs(ctx context.Context, trackerID int64) error {
	jobs, err := s.GetJobs(ctx)
	if err != nil {
		return err
	}
	trackerIDStr := strconv.FormatInt(trackerID, 10)
	for _, j := range jobs {
		if j.Category == domain.TrackerSync {
			if v, isOk := j.Payload["tracker_id"]; !isOk || v != trackerIDStr {
				continue
			}
			s.jobsRepo.Delete(ctx, j.ID)
		}
	}
	return nil
}
