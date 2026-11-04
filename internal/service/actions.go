package service

import (
	"context"
	"fmt"
	"github.com/TrackerSquared/TrackerSquared/internal/domain"
	"log/slog"
	"time"
)

type TrackerActionService struct {
	trackers    *TrackerService
	credRepo    domain.CredentialRepository
	factory     *ClientFactory
	defRegistry domain.DefinitionRegistry
}

func NewTrackerActionService(
	trackers *TrackerService,
	credRepo domain.CredentialRepository,
	factory *ClientFactory,
	defRegistry domain.DefinitionRegistry,
) *TrackerActionService {
	return &TrackerActionService{
		trackers:    trackers,
		credRepo:    credRepo,
		factory:     factory,
		defRegistry: defRegistry,
	}
}

func (s *TrackerActionService) GetActionType() domain.ActionType {
	return domain.TrackerAction
}

func (s *TrackerActionService) Execute(ctx context.Context, action *domain.Action) error {
	trackerID := action.Payload["tracker_id"]
	tracker, err := s.trackers.GetTracker(ctx, trackerID)
	if err != nil {
		return err
	}

	switch action.Target {
	case domain.SetJoinDate:
		return s.setJoinDate(ctx, action, tracker)
	default:
		return s.executeTrackerAction(ctx, action, tracker)
	}

}

func (s *TrackerActionService) Validate(ctx context.Context, action *domain.Action) error {
	if action.Type != domain.TrackerAction {
		return domain.ErrBadAction
	}
	switch action.Target {
	case domain.SetJoinDate:
		_, ok := action.Payload["tracker_id"]
		if !ok {
			return domain.ErrBadAction
		}
		joinDate, ok := action.Payload["join_date"]
		if !ok {
			return domain.ErrBadAction
		}
		_, err := time.Parse(time.RFC3339, joinDate)
		if err != nil {
			return fmt.Errorf("%w: %w", domain.ErrBadAction, err)
		}
	default:
		trackerID, ok := action.Payload["tracker_id"]
		if !ok {
			return domain.ErrBadAction
		}
		tracker, err := s.trackers.GetTracker(ctx, trackerID)
		if err != nil {
			return err
		}
		def, found := s.defRegistry.Find(tracker.URL, tracker.Slug)
		if !found {
			return domain.ErrNotFound
		}
		trackerAction := def.GetAction(string(action.Target))
		if trackerAction == nil {
			return domain.ErrNotFound
		}
	}
	return nil
}

func (s *TrackerActionService) ListTrackerActions(ctx context.Context, trackerID string) (*[]domain.ActionDef, error) {
	tracker, err := s.trackers.GetTracker(ctx, trackerID)
	if err != nil {
		return nil, err
	}

	def, isPresent := s.defRegistry.Find(tracker.URL, tracker.Slug)
	if !isPresent {
		return nil, domain.ErrNotFound
	}
	return &def.Actions, nil
}

func (s *TrackerActionService) executeTrackerAction(ctx context.Context, action *domain.Action, tracker *domain.Tracker) error {
	creds, err := s.credRepo.GetByTrackerID(ctx, tracker.ID)
	if err != nil {
		return fmt.Errorf("failed to get credentials for tracker %d: %w", tracker.ID, err)
	}

	client, err := s.factory.GetTrackerClient(tracker, creds)
	if err != nil {
		slog.Error("failed to get actioner for tracker", "error", err)
		return err
	}

	def, found := s.defRegistry.Find(tracker.URL, tracker.Slug)
	if !found {
		return domain.ErrNotFound
	}
	trackerAction := def.GetAction(string(action.Target))
	if trackerAction == nil {
		return domain.ErrNotFound
	}

	return client.PerformAction(ctx, trackerAction, creds)
}

func (s *TrackerActionService) setJoinDate(ctx context.Context, action *domain.Action, tracker *domain.Tracker) error {
	joinDate, err := time.Parse(time.RFC3339, action.Payload["join_date"])
	if err != nil {
		return err
	}
	tracker.JoinDate = &joinDate
	err = s.trackers.UpdateTracker(ctx, tracker)
	if err != nil {
		return err
	}
	return nil
}
