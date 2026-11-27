package service

import (
	"context"
	"log/slog"
	"maps"
	"strconv"
	"time"

	"github.com/TrackerSquared/TrackerSquared/internal/domain"
)

type EvaluatorService struct {
	automationService *AutomationService
	actionDispatcher  domain.ActionDispatcher
	dataRepo          domain.DataPointRepository
}

func NewEvaluatorService(
	automationService *AutomationService,
	actionDispatcher domain.ActionDispatcher,
	dataRepo domain.DataPointRepository,
) *EvaluatorService {
	return &EvaluatorService{
		automationService: automationService,
		actionDispatcher:  actionDispatcher,
		dataRepo:          dataRepo,
	}
}

func (s *EvaluatorService) runActions(ctx context.Context, actions domain.Actions, fieldsToAdd map[string]string) error {
	for _, action := range actions {
		payload := make(map[string]string, len(action.Payload)+len(fieldsToAdd))
		maps.Copy(payload, action.Payload)
		action.Payload = payload
		for k, v := range fieldsToAdd {
			if _, exists := action.Payload[k]; !exists {
				action.Payload[k] = v
			}
		}
		if err := s.actionDispatcher.Dispatch(ctx, &action); err != nil {
			return err
		}
	}
	return nil
}

func (s *EvaluatorService) runAutomation(ctx context.Context, automation domain.Automation, data domain.DataPoint, t time.Time, bufferRatio float64) {
	if !automation.IsEnabled {
		return
	}
	lastTriggered, err := automation.FindTrackerLastTriggered(data.TrackerSlug)
	if err != nil {
		slog.Error("failed to find when automation last triggered", "automation_id", automation.ID, "tracker_slug", data.TrackerSlug, "error", err)
		return
	}
	if time.Since(*lastTriggered) < time.Duration(automation.CooldownSeconds)*time.Second {
		slog.Debug("automation skipped, still in cooldown", "automation_id", automation.ID, "tracker_slug", data.TrackerSlug, "since_triggered", time.Since(*lastTriggered), "cooldown", time.Duration(automation.CooldownSeconds)*time.Second)
		return
	}
	getData := func(t time.Time) (domain.DataPoint, error) {
		var dp *domain.DataPoint
		dp, err = s.dataRepo.GetBackfilledDataPoint(ctx, data.TrackerSlug, domain.DataPointFilter{To: t, Order: "DESC"})
		if err != nil {
			return domain.DataPoint{}, err
		}
		return *dp, nil
	}
	env := domain.NewEnv(data, bufferRatio, t, getData)
	shouldActionRun, err := automation.Trigger.Check(env)
	if err != nil {
		slog.Warn("automation evaluation skipped", "automation_id", automation.ID, "error", err)
		return
	}
	slog.Debug("automation evaluation complete", "automation_id", automation.ID, "tracker_slug", data.TrackerSlug, "result", shouldActionRun)
	if shouldActionRun {
		fieldsToAdd := map[string]string{
			"tracker_slug":  data.TrackerSlug,
			"automation_id": strconv.FormatInt(automation.ID, 10),
		}
		err := s.runActions(ctx, automation.Actions, fieldsToAdd)
		if err != nil {
			slog.Warn("failed to run automation actions", "automation_id", automation.ID, "tracker_slug", data.TrackerSlug, "error", err)
			return
		}
		s.automationService.SetAutomationTriggeredNow(ctx, strconv.FormatInt(automation.ID, 10), data.TrackerSlug)
		isTrigger, _ := automation.Trigger.IncludesMetric(domain.TriggerTime)
		if isTrigger {
			automation.IsEnabled = false
			s.automationService.UpdateAutomation(ctx,
				&automation,
				strconv.FormatInt(automation.ID, 10),
			)
		}
	}
}

func (s *EvaluatorService) EvaluateDataPoint(ctx context.Context, dataPoint *domain.DataPoint, tracker *domain.Tracker) error {
	automations, err := s.automationService.GetTrackerAutomations(ctx, dataPoint.TrackerSlug)
	if err != nil {
		return err
	}

	bufferRatio := 1.0
	if tracker.Definition.BufferRatio != nil {
		bufferRatio = *tracker.Definition.BufferRatio
	}

	for _, automation := range automations {
		s.runAutomation(ctx, *automation, *dataPoint, dataPoint.Timestamp, bufferRatio)
	}

	return nil
}

func (s *EvaluatorService) RunTimeAutomation(ctx context.Context, automation domain.Automation, time time.Time, trackerSlug string) {
	s.runAutomation(ctx, automation, domain.DataPoint{TrackerSlug: trackerSlug}, time, 1)
}
