package service

import (
	"context"
	"github.com/TrackerSquared/TrackerSquared/internal/domain"
	"log/slog"
	"time"
)

type SchedulerService struct {
	jobsService       *JobsService
	syncService       *SyncService
	evaluator         *EvaluatorService
	targetService     *TargetService
	automationService *AutomationService
	now               time.Time
}

func NewSchedulerService(
	jobsService *JobsService,
	syncService *SyncService,
	evaluator *EvaluatorService,
	targetService *TargetService,
	automationService *AutomationService,
) *SchedulerService {
	return &SchedulerService{
		jobsService:       jobsService,
		syncService:       syncService,
		evaluator:         evaluator,
		automationService: automationService,
		targetService:     targetService,
	}
}

func (s *SchedulerService) runAutomationJob(ctx context.Context, job *domain.Job) {
	if job.Payload == nil {
		slog.Warn("automation job missing payload, skipped", "job", job)
		return
	}
	automationID, isOk := job.Payload["automation_id"]
	if !isOk {
		slog.Warn("sync job missing automation id, skipped", "job", job)
		return
	}
	automation, err := s.automationService.GetAutomation(ctx, automationID)
	if err != nil {
		slog.Warn("failed to get automation for automation job", "job", job)
		return
	}

	for _, t := range automation.Trackers {
		s.evaluator.RunTimeAutomation(ctx, *automation, s.now, t.TrackerSlug)
	}
}

func (s *SchedulerService) runSyncJob(ctx context.Context, job *domain.Job) {
	if job.Payload == nil {
		slog.Warn("sync job missing payload, skipped", "job", job)
		return
	}
	trackerSlug, isOk := job.Payload["tracker_slug"]
	if !isOk {
		slog.Warn("sync job missing tracker id, skipped", "job", job)
		return
	}

	src, isOk := job.Payload["source"]
	if !isOk {
		slog.Warn("sync job is missing source", "job", job, "tracker_slug", trackerSlug)
		return
	}
	source := domain.DataSource(src)
	if !source.Validate() {
		slog.Error("bad source passed", "source", src)
		return
	}

	go func() {
		if err := s.syncService.SyncTrackerStats(ctx, trackerSlug, source); err != nil {
			slog.Error("failed to sync tracker stats", "error", err)
		}
	}()
}

func (s *SchedulerService) runTargetJob(ctx context.Context) {
	go func() {
		_, err := s.targetService.CheckTargets(ctx)
		if err != nil {
			slog.Error("failed to check targets", "error", err)
		}
	}()
}

func (s *SchedulerService) runJobs(ctx context.Context) error {
	jobs, err := s.jobsService.GetJobs(ctx)
	if err != nil {
		return err
	}

	s.now = time.Now().UTC()
	for _, job := range jobs {
		if s.now.Before(job.NextRun) {
			continue
		}

		switch job.Category {
		case domain.TrackerSync:
			s.runSyncJob(ctx, job)
		case domain.AutomationJob:
			s.runAutomationJob(ctx, job)
		case domain.TargetJob:
			s.runTargetJob(ctx)
		default:
			slog.Warn("unknown job type", "type", job.Category)
		}
		if job.CooldownSeconds == -1 {
			s.jobsService.Remove(ctx, job.ID)
			continue
		}
		nextRunTime := s.now.Add(time.Duration(job.CooldownSeconds) * time.Second)
		s.jobsService.UpdateRunTime(ctx, job.ID, s.now, nextRunTime)
	}
	return nil
}

func (s *SchedulerService) Start(ctx context.Context) error {
	ticker := time.NewTicker(30 * time.Second)
	defer ticker.Stop()

	if err := s.runJobs(ctx); err != nil {
		slog.Error("scheduler error running jobs", "error", err)
	}
	for {
		select {
		case <-ctx.Done():
			slog.Info("scheduler stopped")
			return nil
		case <-ticker.C:
			if err := s.runJobs(ctx); err != nil {
				slog.Error("scheduler error running jobs", "error", err)
			}
		}
	}
}
