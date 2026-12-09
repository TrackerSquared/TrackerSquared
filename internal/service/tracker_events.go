package service

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"time"

	"github.com/TrackerSquared/TrackerSquared/internal/domain"
)

type TrackerEventService struct {
	repo          domain.TrackerEventsRepository
	trackerFinder domain.TrackerFinder
	transactor    domain.Transactor
	events        *EventBroker[domain.Event]
}

func NewTrackerEventService(
	repo domain.TrackerEventsRepository,
	trackerFinder domain.TrackerFinder,
	transactor domain.Transactor,
	events *EventBroker[domain.Event],
) *TrackerEventService {
	return &TrackerEventService{
		repo:          repo,
		trackerFinder: trackerFinder,
		transactor:    transactor,
		events:        events,
	}
}

func (s *TrackerEventService) Get(ctx context.Context, id int64) (*domain.TrackerEvent, error) {
	return s.repo.Get(ctx, id)
}

func (s *TrackerEventService) List(ctx context.Context, from *time.Time, to *time.Time) ([]*domain.TrackerEvent, error) {
	if err := checkRange(from, to); err != nil {
		return nil, err
	}
	return s.repo.List(ctx, from, to)
}

func (s *TrackerEventService) ListByTracker(ctx context.Context, trackerSlug string, from *time.Time, to *time.Time) ([]*domain.TrackerEvent, error) {
	if err := checkRange(from, to); err != nil {
		return nil, err
	}
	return s.repo.ListByTracker(ctx, trackerSlug, from, to)
}

func (s *TrackerEventService) ListActive(ctx context.Context) ([]*domain.TrackerEvent, error) {
	return s.repo.ListByState(ctx, domain.ActiveEventState)
}

func (s *TrackerEventService) Create(ctx context.Context, event *domain.TrackerEvent, triggerEvents bool) error {
	event.State = event.StateAt(time.Now())
	if err := event.Validate(); err != nil {
		return err
	}

	err := s.transactor.WithinTx(ctx, func(ctx context.Context) error {
		if err := s.checkOverlap(ctx, event); err != nil {
			return err
		}
		return s.repo.Create(ctx, event)
	})
	if err != nil {
		return err
	}
	s.events.Broadcast(domain.NewTrackerEventEvent(event.TrackerSlug))
	return nil
}

func (s *TrackerEventService) Update(ctx context.Context, event *domain.TrackerEvent, triggerEvents bool) error {
	err := s.transactor.WithinTx(ctx, func(ctx context.Context) error {
		existing, err := s.repo.Get(ctx, event.ID)
		if err != nil {
			return err
		}
		if event.TrackerSlug != "" && event.TrackerSlug != existing.TrackerSlug {
			return fmt.Errorf("tracker slug does not match, got: %q, want %q: %w", event.TrackerSlug, existing.TrackerSlug, domain.ErrBadRequest)
		}
		event.TrackerSlug = existing.TrackerSlug
		event.State = event.StateAt(time.Now())
		if err := event.Validate(); err != nil {
			return err
		}
		if !canMoveState(existing.State, event.State) {
			return fmt.Errorf("cannot move a %s event to %s: %w", existing.State, event.State, domain.ErrBadRequest)
		}
		if err := s.checkOverlap(ctx, event); err != nil {
			return err
		}

		if err := s.repo.Update(ctx, event); err != nil {
			return err
		}
		if event.State != existing.State {
			changed, err := s.repo.UpdateState(ctx, event.ID, existing.State, event.State)
			if err != nil {
				return err
			}
			if !changed {
				return fmt.Errorf("event %d changed state during the update, retry: %w", event.ID, domain.ErrConflict)
			}
		}
		event.CreatedAt = existing.CreatedAt
		return nil
	})
	if err != nil {
		return err
	}
	s.events.Broadcast(domain.NewTrackerEventEvent(event.TrackerSlug))
	return nil
}

func (s *TrackerEventService) Delete(ctx context.Context, id int64, triggerEvents bool) error {
	event, err := s.repo.Get(ctx, id)
	if err != nil {
		return err
	}
	if err := s.repo.Delete(ctx, id); err != nil {
		return err
	}
	s.events.Broadcast(domain.NewTrackerEventEvent(event.TrackerSlug))
	return nil
}

func (s *TrackerEventService) Check(ctx context.Context, now time.Time) error {
	toEnd, err := s.repo.ListDueToEnd(ctx, now)
	if err != nil {
		return fmt.Errorf("list events due to end: %w", err)
	}
	toStart, err := s.repo.ListDueToStart(ctx, now)
	if err != nil {
		return fmt.Errorf("list events due to start: %w", err)
	}

	for _, due := range append(toEnd, toStart...) {
		var event *domain.TrackerEvent
		var from domain.TrackerEventState
		err := s.transactor.WithinTx(ctx, func(ctx context.Context) error {
			current, err := s.repo.Get(ctx, due.ID)
			if err != nil {
				return err
			}
			to := current.StateAt(now)
			if to == current.State || !canMoveState(current.State, to) {
				return nil
			}
			changed, err := s.repo.UpdateState(ctx, current.ID, current.State, to)
			if err != nil || !changed {
				return err
			}
			from = current.State
			current.State = to
			event = current
			return nil
		})
		if errors.Is(err, domain.ErrNotFound) {
			continue
		}
		if err != nil {
			slog.Error("failed to sweep tracker event", "event_id", due.ID, "tracker_slug", due.TrackerSlug, "error", err)
			continue
		}
		if event == nil {
			continue
		}
		react := false
		tracker, err := s.trackerFinder.GetTracker(ctx, event.TrackerSlug)
		if err != nil {
			slog.Error("failed to get tracker after event state change, reactions skipped", "event_id", event.ID, "tracker_slug", event.TrackerSlug, "error", err)
		} else {
			react = tracker.IsActive
		}
		s.afterStateChange(ctx, event, from, react)
	}
	return nil
}

func (s *TrackerEventService) afterStateChange(ctx context.Context, event *domain.TrackerEvent, from domain.TrackerEventState, react bool) {
	s.events.Broadcast(domain.NewTrackerEventEvent(event.TrackerSlug))
}

func (s *TrackerEventService) checkOverlap(ctx context.Context, event *domain.TrackerEvent) error {
	existing, err := s.repo.ListMergeable(ctx, event.TrackerSlug, event.Kind, event.StartsAt, event.EndsAt)
	if err != nil {
		return err
	}
	for _, e := range existing {
		if e.ID == event.ID {
			continue
		}
		return fmt.Errorf("event %d (%s to %s): %w",
			e.ID,
			e.StartsAt.UTC().Format(time.RFC3339),
			e.EndsAt.UTC().Format(time.RFC3339),
			domain.ErrTrackerEventOverlap,
		)
	}
	return nil
}

func canMoveState(from domain.TrackerEventState, to domain.TrackerEventState) bool {
	switch from {
	case domain.ScheduledEventState:
		return true
	case domain.ActiveEventState:
		return to == domain.ActiveEventState || to == domain.EndedEventState
	case domain.EndedEventState:
		return to == domain.EndedEventState
	default:
		return false
	}
}

func checkRange(from *time.Time, to *time.Time) error {
	if from != nil && to != nil && !from.IsZero() && !to.IsZero() && from.After(*to) {
		return fmt.Errorf("from must be before to: %w", domain.ErrBadRequest)
	}
	return nil
}
