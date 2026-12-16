package service

import (
	"context"
	"log/slog"
	"math/rand/v2"
	"time"

	"github.com/TrackerSquared/TrackerSquared/internal/domain"
)

type SchedulerService struct {
	jobsService       *JobsService
	syncService       *SyncService
	evaluator         *EvaluatorService
	targetService     *TargetService
	automationService *AutomationService
	systemService     *SystemService
	eventService      *TrackerEventService
	now               time.Time
}

func NewSchedulerService(
	jobsService *JobsService,
	syncService *SyncService,
	evaluator *EvaluatorService,
	targetService *TargetService,
	automationService *AutomationService,
	systemService *SystemService,
	eventService *TrackerEventService,
) *SchedulerService {
	return &SchedulerService{
		jobsService:       jobsService,
		syncService:       syncService,
		evaluator:         evaluator,
		automationService: automationService,
		targetService:     targetService,
		systemService:     systemService,
		eventService:      eventService,
	}
}

func (s *SchedulerService) runAutomationJob(ctx context.Context, job *domain.Job) {
	if job.Payload == nil {
		slog.Warn("automation job missing payload, skipped", "job_id", job.ID)
		return
	}
	automationID, isOk := job.Payload["automation_id"]
	if !isOk {
		slog.Warn("automation job missing automation id, skipped", "job_id", job.ID)
		return
	}
	automation, err := s.automationService.GetAutomation(ctx, automationID)
	if err != nil {
		slog.Warn("failed to get automation for automation job", "job_id", job.ID, "automation_id", automationID, "error", err)
		return
	}

	for _, t := range automation.Trackers {
		s.evaluator.RunTimeAutomation(ctx, *automation, s.now, t.TrackerSlug)
	}
}

func (s *SchedulerService) runAutomationEvaluateJob(ctx context.Context, job *domain.Job) {
	if job.Payload == nil {
		slog.Warn("automation evaluate job missing payload, skipped", "job_id", job.ID)
		return
	}
	automationID, isOk := job.Payload["automation_id"]
	if !isOk {
		slog.Warn("automation evaluate job missing automation id, skipped", "job_id", job.ID)
		return
	}
	trackerSlug, isOk := job.Payload["tracker_slug"]
	if !isOk {
		slog.Warn("automation evaluate job missing tracker slug, skipped", "job_id", job.ID)
		return
	}
	automation, err := s.automationService.GetAutomation(ctx, automationID)
	if err != nil {
		slog.Warn("failed to get automation for automation evaluate job", "job_id", job.ID, "automation_id", automationID, "error", err)
		return
	}
	if err := s.evaluator.EvaluateLinked(ctx, *automation, trackerSlug, s.now); err != nil {
		slog.Warn("failed to evaluate linked automation", "job_id", job.ID, "automation_id", automationID, "tracker_slug", trackerSlug, "error", err)
	}
}

func (s *SchedulerService) runSyncJob(ctx context.Context, job *domain.Job) {
	if job.Payload == nil {
		slog.Warn("sync job missing payload, skipped", "job_id", job.ID)
		return
	}
	trackerSlug, isOk := job.Payload["tracker_slug"]
	if !isOk {
		slog.Warn("sync job missing tracker slug, skipped", "job_id", job.ID)
		return
	}

	src, isOk := job.Payload["source"]
	if !isOk {
		slog.Warn("sync job missing source, skipped", "job_id", job.ID, "tracker_slug", trackerSlug)
		return
	}
	source := domain.DataSource(src)
	if !source.Validate() {
		slog.Warn("sync job has unknown source, skipped", "job_id", job.ID, "tracker_slug", trackerSlug, "source", src)
		return
	}

	go func() {
		if err := s.syncService.SyncTrackerStats(ctx, trackerSlug, source); err != nil {
			slog.Warn("scheduled sync failed", "tracker_slug", trackerSlug, "source", source, "error", err)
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

func (s *SchedulerService) runVersionJob(ctx context.Context) {
	go func() {

		err := s.systemService.CheckForUpdate(ctx)
		if err != nil {
			slog.Error("failed to check latest version", "error", err)
		}
	}()
}

func (s *SchedulerService) runTrackerEventJob(ctx context.Context) {
	now := s.now
	go func() {
		if err := s.eventService.Check(ctx, now); err != nil {
			slog.Error("failed to sweep tracker events", "error", err)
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

		nextRunTime := s.now.Add(time.Duration(job.CooldownSeconds) * time.Second)
		switch job.Category {
		case domain.TrackerSync:
			s.runSyncJob(ctx, job)
			maxJitter := (time.Duration(job.CooldownSeconds) * time.Second) / 10
			if maxJitter > 0 {
				nextRunTime = nextRunTime.Add(rand.N(maxJitter))
			}
		case domain.AutomationJob:
			s.runAutomationJob(ctx, job)
		case domain.AutomationEvaluateJob:
			s.runAutomationEvaluateJob(ctx, job)
		case domain.TargetJob:
			s.runTargetJob(ctx)
		case domain.VersionJob:
			s.runVersionJob(ctx)
		case domain.TrackerEventJob:
			s.runTrackerEventJob(ctx)
		default:
			slog.Warn("unknown job type", "job_id", job.ID, "type", job.Category)
		}
		if job.CooldownSeconds == -1 {
			s.jobsService.Remove(ctx, job.ID)
			continue
		}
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
