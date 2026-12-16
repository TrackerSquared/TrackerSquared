package service

import (
	"context"
	"errors"
	"log/slog"
	"maps"
	"slices"
	"strconv"
	"time"

	"github.com/TrackerSquared/TrackerSquared/internal/domain"
)

type EvaluatorService struct {
	automationService *AutomationService
	actionDispatcher  domain.ActionDispatcher
	dataRepo          domain.DataPointRepository
	trackerEventRepo  domain.TrackerEventsRepository
	trackerFinder     domain.TrackerFinder
}

func NewEvaluatorService(
	automationService *AutomationService,
	actionDispatcher domain.ActionDispatcher,
	dataRepo domain.DataPointRepository,
	trackerEventRepo domain.TrackerEventsRepository,
	trackerFinder domain.TrackerFinder,
) *EvaluatorService {
	return &EvaluatorService{
		automationService: automationService,
		actionDispatcher:  actionDispatcher,
		dataRepo:          dataRepo,
		trackerEventRepo:  trackerEventRepo,
		trackerFinder:     trackerFinder,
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

func (s *EvaluatorService) trackerEventSnapshot(ctx context.Context, tracker *domain.Tracker) (*domain.TrackerEventSnapshot, error) {
	active, err := s.trackerEventRepo.ListByState(ctx, domain.ActiveEventState)
	if err != nil {
		return nil, err
	}
	snapshot := &domain.TrackerEventSnapshot{
		HasFreeleechPerk: tracker.HasUnlock(domain.FreeleechUnlock),
	}
	for _, e := range active {
		if e.TrackerSlug == tracker.Slug {
			snapshot.Active = append(snapshot.Active, *e)
		}
	}
	return snapshot, nil
}

func (s *EvaluatorService) runAutomation(ctx context.Context, automation domain.Automation, data domain.DataPoint, t time.Time, bufferRatio float64, events *domain.TrackerEventSnapshot) {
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
	if events != nil {
		env = domain.WithTrackerEvents(env, *events)
	}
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

	events, err := s.trackerEventSnapshot(ctx, tracker)
	if err != nil {
		slog.Warn("failed to load tracker events for automations, event conditions will be skipped", "tracker_slug", tracker.Slug, "error", err)
	}

	for _, automation := range automations {
		s.runAutomation(ctx, *automation, *dataPoint, dataPoint.Timestamp, bufferRatio, events)
	}

	return nil
}

func (s *EvaluatorService) RunTimeAutomation(ctx context.Context, automation domain.Automation, time time.Time, trackerSlug string) {
	var events *domain.TrackerEventSnapshot
	bufferRatio := 1.0
	tracker, err := s.trackerFinder.GetTracker(ctx, trackerSlug)
	if err == nil {
		if tracker.Definition.BufferRatio != nil {
			bufferRatio = *tracker.Definition.BufferRatio
		}
		events, err = s.trackerEventSnapshot(ctx, tracker)
	}
	if err != nil {
		slog.Warn("failed to load tracker events for automations, event conditions will be skipped", "tracker_slug", trackerSlug, "error", err)
	}
	data := domain.DataPoint{TrackerSlug: trackerSlug}
	dp, err := s.dataRepo.GetBackfilledDataPoint(ctx, trackerSlug, domain.DataPointFilter{To: time, Order: "DESC"})
	if err == nil {
		data = *dp
	} else if !errors.Is(err, domain.ErrNotFound) {
		slog.Warn("failed to load latest datapoint for timed automation, skipped", "automation_id", automation.ID, "tracker_slug", trackerSlug, "error", err)
		return
	}
	s.runAutomation(ctx, automation, data, time, bufferRatio, events)
}

func (s *EvaluatorService) EvaluateLinked(ctx context.Context, automation domain.Automation, trackerSlug string, now time.Time) error {
	if _, err := automation.FindTrackerLastTriggered(trackerSlug); err != nil {
		slog.Debug("automation no longer linked to tracker, evaluation skipped", "automation_id", automation.ID, "tracker_slug", trackerSlug)
		return nil
	}
	tracker, err := s.trackerFinder.GetTracker(ctx, trackerSlug)
	if err != nil {
		return err
	}
	if !tracker.IsActive {
		return nil
	}
	dp, err := s.dataRepo.GetBackfilledDataPoint(ctx, trackerSlug, domain.DataPointFilter{To: now, Order: "DESC"})
	if errors.Is(err, domain.ErrNotFound) {
		return nil
	}
	if err != nil {
		return err
	}
	bufferRatio := 1.0
	if tracker.Definition.BufferRatio != nil {
		bufferRatio = *tracker.Definition.BufferRatio
	}
	events, err := s.trackerEventSnapshot(ctx, tracker)
	if err != nil {
		slog.Warn("failed to load tracker events for automations, event conditions will be skipped", "tracker_slug", trackerSlug, "error", err)
	}
	s.runAutomation(ctx, automation, *dp, now, bufferRatio, events)
	return nil
}

func (s *EvaluatorService) EvaluateTrackerEvent(ctx context.Context, trackerSlug string, change domain.TrackerEventChange) error {
	tracker, err := s.trackerFinder.GetTracker(ctx, trackerSlug)
	if err != nil {
		return err
	}
	bufferRatio := 1.0
	if tracker.Definition.BufferRatio != nil {
		bufferRatio = *tracker.Definition.BufferRatio
	}
	now := time.Now()
	data := domain.DataPoint{TrackerSlug: trackerSlug}
	dp, err := s.dataRepo.GetBackfilledDataPoint(ctx, trackerSlug, domain.DataPointFilter{To: now, Order: "DESC"})
	if err == nil {
		data = *dp
	} else if !errors.Is(err, domain.ErrNotFound) {
		return err
	}

	changes := []domain.TrackerEventChange{change}
	if change.From == domain.ScheduledEventState && change.Event.State == domain.EndedEventState {
		started := change.Event
		started.State = domain.ActiveEventState
		changes = []domain.TrackerEventChange{
			{Event: started, From: domain.ScheduledEventState},
			{Event: change.Event, From: domain.ActiveEventState},
		}
	}

	for _, c := range changes {
		events, err := s.trackerEventSnapshot(ctx, tracker)
		if err != nil {
			return err
		}
		events.Change = &c
		isListed := slices.ContainsFunc(events.Active, func(e domain.TrackerEvent) bool { return e.ID == c.Event.ID })
		if c.Event.State == domain.ActiveEventState && !isListed {
			events.Active = append(events.Active, c.Event)
		}
		automations, err := s.automationService.GetTrackerAutomations(ctx, trackerSlug)
		if err != nil {
			return err
		}
		for _, automation := range automations {
			s.runAutomation(ctx, *automation, data, now, bufferRatio, events)
		}
	}
	return nil
}
