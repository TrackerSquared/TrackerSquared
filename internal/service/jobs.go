package service

import (
	"context"
	"fmt"
	"log/slog"
	"strconv"
	"time"

	"github.com/TrackerSquared/TrackerSquared/internal/domain"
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

func (s *JobsService) QueueJob(ctx context.Context, id int64) error {
	return s.jobsRepo.UpdateNextRun(ctx, id, time.Now().UTC())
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
			if err := s.jobsRepo.Delete(ctx, j.ID); err != nil {
				return err
			}
		}
	}
	return nil
}

func (s *JobsService) SetupSystemJobs(ctx context.Context, willUpdate bool) error {
	err := s.jobsRepo.DeleteByCategory(ctx, domain.VersionJob)
	if err != nil {
		return err
	}
	err = s.jobsRepo.DeleteByCategory(ctx, domain.TrackerEventJob)
	if err != nil {
		return err
	}
	err = s.AddJob(ctx, &domain.Job{Category: domain.TrackerEventJob, NextRun: time.Now().UTC()})
	if err != nil {
		return fmt.Errorf("add tracker event job: %w", err)
	}
	if !willUpdate {
		return nil
	}
	now := time.Now()
	nextMidnight := time.Date(now.Year(), now.Month(), now.Day(), 0, 0, 0, 0, now.Location())
	if !nextMidnight.After(now) {
		nextMidnight = nextMidnight.AddDate(0, 0, 1)
	}
	nextMidnight = nextMidnight.UTC()
	err = s.AddJob(ctx, &domain.Job{Category: domain.VersionJob, CooldownSeconds: 60 * 60 * 24, NextRun: nextMidnight})
	if err != nil {
		slog.Error("failed to add version check job")
	}
	return nil
}

func (s *JobsService) SetupSyncJobs(ctx context.Context, allSources map[string][]*domain.Source) error {
	err := s.jobsRepo.DeleteByCategory(ctx, domain.TrackerSync)
	if err != nil {
		return err
	}

	for trackerSlug, sources := range allSources {
		for _, source := range sources {
			err := s.AddSyncJob(ctx, trackerSlug, *source)
			if err != nil {
				slog.Warn("failed to add sync job", "tracker_slug", trackerSlug, "error", err)
			}
		}
	}
	return nil
}

func (s *JobsService) SetupTargetJob(ctx context.Context) error {
	err := s.jobsRepo.DeleteByCategory(ctx, domain.TargetJob)
	if err != nil {
		return err
	}

	cooldownSeconds := int64(60 * 60)
	lastRun := time.Time{}
	nextRun := time.Now().UTC()

	err = s.AddJob(ctx, &domain.Job{
		Category:        domain.TargetJob,
		LastRun:         lastRun,
		NextRun:         nextRun,
		CooldownSeconds: cooldownSeconds,
	})
	if err != nil {
		return fmt.Errorf("add target job: %w", err)
	}
	return nil
}

func (s *JobsService) AddSyncJob(ctx context.Context, trackerSlug string, source domain.Source) error {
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
			"tracker_slug": trackerSlug,
			"source":       string(source.Source),
		},
		LastRun:         lastSync,
		NextRun:         nextSync,
		CooldownSeconds: cooldownSeconds,
	})
}

func (s *JobsService) AddAutomationEvaluateJob(ctx context.Context, automationID int64, trackerSlug string) error {
	return s.AddJob(ctx, &domain.Job{
		Category: domain.AutomationEvaluateJob,
		Payload: domain.JobPayload{
			"automation_id": strconv.FormatInt(automationID, 10),
			"tracker_slug":  trackerSlug,
		},
		NextRun:         time.Now().UTC(),
		CooldownSeconds: -1,
	})
}

func (s *JobsService) RemoveSyncJob(ctx context.Context, trackerSlug string, source domain.DataSource) error {
	jobs, err := s.GetJobs(ctx)
	if err != nil {
		return err
	}
	for _, j := range jobs {
		if j.Category == domain.TrackerSync {
			if v, isOk := j.Payload["tracker_slug"]; !isOk || v != trackerSlug {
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

func (s *JobsService) RemoveTrackerSyncJobs(ctx context.Context, trackerSlug string) error {
	jobs, err := s.GetJobs(ctx)
	if err != nil {
		return err
	}
	for _, j := range jobs {
		if j.Category == domain.TrackerSync {
			if v, isOk := j.Payload["tracker_slug"]; !isOk || v != trackerSlug {
				continue
			}
			s.jobsRepo.Delete(ctx, j.ID)
		}
	}
	return nil
}

func (s *JobsService) OnSettingChange(ctx context.Context, oldSetting, newSetting *domain.GeneralSettings) {
	if oldSetting.CheckForUpdates != newSetting.CheckForUpdates {
		err := s.SetupSystemJobs(ctx, newSetting.CheckForUpdates)
		if err != nil {
			slog.Error("failed to upadate version job", "error", err)
		}
	}
}
