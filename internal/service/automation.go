package service

import (
	"context"
	"fmt"
	"slices"
	"strconv"
	"time"

	"github.com/TrackerSquared/TrackerSquared/internal/domain"
)

type AutomationService struct {
	repo             domain.AutomationRepository
	actionDispatcher domain.ActionDispatcher
	jobsService      *JobsService
	transactor       domain.Transactor
}

func NewAutomationService(
	automationRepo domain.AutomationRepository,
	actionDispatcher domain.ActionDispatcher,
	jobsService *JobsService,
	transactor domain.Transactor,

) *AutomationService {
	return &AutomationService{
		repo:             automationRepo,
		actionDispatcher: actionDispatcher,
		jobsService:      jobsService,
		transactor:       transactor,
	}
}

func (s *AutomationService) GetActionType() domain.ActionType {
	return domain.AutomationAction
}

func (s *AutomationService) Execute(ctx context.Context, action *domain.Action) error {
	if action.Type != domain.AutomationAction {
		return fmt.Errorf("incorrect automation passed")
	}

	switch action.Target {
	case domain.DeleteAutomation:
		{
			automationIDStr := action.Payload["automation_id"]
			automationID, err := strconv.ParseInt(automationIDStr, 10, 64)
			if err != nil {
				return err
			}
			return s.repo.Delete(ctx, automationID)
		}
	default:
		return fmt.Errorf("unknown target for automation")
	}
}

func (s *AutomationService) Validate(ctx context.Context, action *domain.Action) error {
	if action.Type != domain.AutomationAction {
		return domain.ErrBadAction
	}
	switch action.Target {
	case domain.DeleteAutomation:
		_, ok := action.Payload["automation_id"]
		if !ok {
			return domain.ErrBadAction
		}
	default:
		return domain.ErrBadAction
	}
	return nil
}

func (s *AutomationService) GetAutomations(ctx context.Context) ([]*domain.Automation, error) {
	return s.repo.Get(ctx)
}

func (s *AutomationService) scheduleAutomation(ctx context.Context, automation *domain.Automation) error {
	if !automation.IsEnabled {
		return nil
	}
	isTrue, err := automation.Trigger.Check(domain.NewEmptyEnv())
	if isOk, v := automation.Trigger.IncludesMetric(domain.TriggerTime); isOk {
		triggerTime, ok := v.(time.Time)
		if !ok {
			return fmt.Errorf("invalid trigger time")
		}
		job := domain.Job{
			Category:        domain.AutomationJob,
			Payload:         map[string]string{"automation_id": strconv.FormatInt(automation.ID, 10)},
			LastRun:         time.Time{},
			NextRun:         triggerTime,
			CooldownSeconds: -1,
		}
		return s.jobsService.AddJob(ctx, &job)
	} else if err == nil && isTrue {
		lastRun := time.Time{}
		for _, t := range automation.Trackers {
			if t.LastTriggered.After(lastRun) {
				lastRun = t.LastTriggered
			}
		}
		nextRun := lastRun.Add(time.Duration(automation.CooldownSeconds) * time.Second)
		job := domain.Job{
			Category:        domain.AutomationJob,
			Payload:         map[string]string{"automation_id": strconv.FormatInt(automation.ID, 10)},
			LastRun:         lastRun,
			NextRun:         nextRun,
			CooldownSeconds: int64(automation.CooldownSeconds),
		}
		return s.jobsService.AddJob(ctx, &job)
	}
	return nil
}

func (s *AutomationService) queueEvaluation(ctx context.Context, automation *domain.Automation, trackerSlugs []string) error {
	if !automation.IsEnabled {
		return nil
	}
	if isTimed, _ := automation.Trigger.IncludesMetric(domain.TriggerTime); isTimed {
		return nil
	}
	for _, slug := range trackerSlugs {
		if err := s.jobsService.AddAutomationEvaluateJob(ctx, automation.ID, slug); err != nil {
			return err
		}
	}
	return nil
}

func (s *AutomationService) AddAutomation(ctx context.Context, automation *domain.Automation, trackerSlugs []string) error {
	if len(trackerSlugs) == 0 {
		return fmt.Errorf("must link at least one tracker")
	}
	err := s.transactor.WithinTx(ctx, func(ctx context.Context) error {
		err := s.repo.Create(ctx, automation)
		if err != nil {
			return err
		}
		err = s.repo.LinkTrackersToAutomation(ctx, automation.ID, trackerSlugs)
		if err != nil {
			return err
		}
		return s.queueEvaluation(ctx, automation, trackerSlugs)
	})

	if err != nil {
		return err
	}

	return s.scheduleAutomation(ctx, automation)
}

func (s *AutomationService) GetAutomation(ctx context.Context, automationID string) (*domain.Automation, error) {
	id, err := strconv.ParseInt(automationID, 10, 64)
	if err != nil {
		return nil, domain.ErrBadRequest
	}
	return s.repo.GetByAutomationID(ctx, id)
}

func (s *AutomationService) UpdateAutomation(ctx context.Context, automation *domain.Automation, automationID string) error {
	id, err := strconv.ParseInt(automationID, 10, 64)
	if err != nil {
		return err
	}
	automation.ID = id
	err = s.repo.Update(ctx, automation)
	if err != nil {
		return err
	}
	s.jobsService.RemoveUsingPayload(ctx, "automation_id", automationID)
	s.scheduleAutomation(ctx, automation)
	linked := make([]string, 0, len(automation.Trackers))
	for _, t := range automation.Trackers {
		linked = append(linked, t.TrackerSlug)
	}
	return s.queueEvaluation(ctx, automation, linked)
}

func (s *AutomationService) DeleteAutomation(ctx context.Context, automationID string) error {
	id, err := strconv.ParseInt(automationID, 10, 64)
	if err != nil {
		return err
	}
	s.jobsService.RemoveUsingPayload(ctx, "automation_id", automationID)
	return s.repo.Delete(ctx, id)
}

func (s *AutomationService) GetTrackerAutomations(ctx context.Context, trackerSlug string) ([]*domain.Automation, error) {
	return s.repo.GetByTrackerSlug(ctx, trackerSlug)
}

func (s *AutomationService) TestAutomation(ctx context.Context, automationID string, trackerSlug string) error {
	automation, err := s.GetAutomation(ctx, automationID)
	if err != nil {
		return err
	}
	for _, action := range automation.Actions {
		if action.Payload == nil {
			action.Payload = make(map[string]string)
		}
		if _, exists := action.Payload["tracker_slug"]; !exists && trackerSlug != "" {
			action.Payload["tracker_slug"] = trackerSlug
		}
		err = s.actionDispatcher.Dispatch(ctx, &action)
		if err != nil {
			return err
		}
	}
	return nil
}

func (s *AutomationService) AddTrackersLink(ctx context.Context, automationID string, trackerSlugs []string) error {
	automation, err := s.GetAutomation(ctx, automationID)
	if err != nil {
		return err
	}
	added := []string{}
	for _, slug := range trackerSlugs {
		if !slices.ContainsFunc(automation.Trackers, func(t domain.TrackerAutomations) bool { return t.TrackerSlug == slug }) {
			added = append(added, slug)
		}
	}
	return s.transactor.WithinTx(ctx, func(ctx context.Context) error {
		err := s.repo.LinkTrackersToAutomation(ctx, automation.ID, trackerSlugs)
		if err != nil {
			return err
		}
		return s.queueEvaluation(ctx, automation, added)
	})
}
func (s *AutomationService) ReplaceAutomationLinks(ctx context.Context, automationID string, trackerSlugs []string) error {
	automation, err := s.GetAutomation(ctx, automationID)
	if err != nil {
		return err
	}
	added := []string{}
	for _, slug := range trackerSlugs {
		if !slices.ContainsFunc(automation.Trackers, func(t domain.TrackerAutomations) bool { return t.TrackerSlug == slug }) {
			added = append(added, slug)
		}
	}
	return s.transactor.WithinTx(ctx, func(ctx context.Context) error {
		err := s.repo.UpdateAutomationLinks(ctx, automation.ID, trackerSlugs)
		if err != nil {
			return err
		}
		return s.queueEvaluation(ctx, automation, added)
	})
}

func (s *AutomationService) DeleteLink(ctx context.Context, automationID string, trackerSlug string) error {
	automation, err := s.GetAutomation(ctx, automationID)
	if err != nil {
		return err
	}
	return s.repo.UnlinkTrackerAndAutomation(ctx, automation.ID, trackerSlug)
}

func (s *AutomationService) SetAutomationTriggeredNow(ctx context.Context, automationID string, trackerSlug string) error {
	automation, err := s.GetAutomation(ctx, automationID)
	if err != nil {
		return err
	}

	return s.repo.UpdateTrackerLastTriggered(ctx, automation.ID, trackerSlug, time.Now().UTC())
}
