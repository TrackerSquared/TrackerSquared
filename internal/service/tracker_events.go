package service

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"net/url"
	"strconv"
	"strings"
	"time"

	"github.com/TrackerSquared/TrackerSquared/internal/domain"
)

type TrackerEventService struct {
	repo          domain.TrackerEventsRepository
	trackerFinder domain.TrackerFinder
	transactor    domain.Transactor
	events        *EventBroker[domain.Event]
	evaluator     *EvaluatorService
}

func NewTrackerEventService(
	repo domain.TrackerEventsRepository,
	trackerFinder domain.TrackerFinder,
	transactor domain.Transactor,
	events *EventBroker[domain.Event],
	evaluator *EvaluatorService,
) *TrackerEventService {
	return &TrackerEventService{
		repo:          repo,
		trackerFinder: trackerFinder,
		transactor:    transactor,
		events:        events,
		evaluator:     evaluator,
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
	if event.State == domain.ActiveEventState {
		s.afterStateChange(ctx, event, "", triggerEvents)
		return nil
	}
	s.events.Broadcast(domain.NewTrackerEventEvent(event.TrackerSlug))
	return nil
}

func (s *TrackerEventService) Update(ctx context.Context, event *domain.TrackerEvent, triggerEvents bool) error {
	var from domain.TrackerEventState
	err := s.transactor.WithinTx(ctx, func(ctx context.Context) error {
		existing, err := s.repo.Get(ctx, event.ID)
		if err != nil {
			return err
		}
		if event.TrackerSlug != "" && event.TrackerSlug != existing.TrackerSlug {
			return fmt.Errorf("tracker slug does not match, got: %q, want %q: %w", event.TrackerSlug, existing.TrackerSlug, domain.ErrBadRequest)
		}
		event.TrackerSlug = existing.TrackerSlug
		event.EndsAtEstimated = false
		from = existing.State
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
	if event.State != from {
		s.afterStateChange(ctx, event, from, triggerEvents)
		return nil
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
	if event.State == domain.ActiveEventState {
		event.State = domain.EndedEventState
		s.afterStateChange(ctx, event, domain.ActiveEventState, triggerEvents)
		return nil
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

func (s *TrackerEventService) ApplyObservation(ctx context.Context, tracker *domain.Tracker, kind domain.TrackerEventKind, observation domain.TrackerEventObservation, polledAt time.Time, endWindow time.Duration) (*domain.TrackerEventChange, *domain.Notification, error) {
	now := time.Now()
	latestEnded, err := s.repo.GetLatestEnded(ctx, tracker.Slug, kind)
	if err != nil && !errors.Is(err, domain.ErrNotFound) {
		return nil, nil, err
	}
	if latestEnded != nil && polledAt.Before(latestEnded.EndsAt) {
		slog.Debug("ignoring stale tracker event observation", "tracker_slug", tracker.Slug, "kind", kind, "polled_at", polledAt, "latest_ended_at", latestEnded.EndsAt)
		return nil, nil, nil
	}

	active, err := s.repo.GetActive(ctx, tracker.Slug, kind)
	if err != nil && !errors.Is(err, domain.ErrNotFound) {
		return nil, nil, err
	}
	kindName := strings.ReplaceAll(string(kind), "_", " ")

	if observation.State == domain.NoneObserved {
		if active == nil {
			return nil, nil, nil
		}
		if active.EndsAtEstimated {
			endedAt := polledAt.UTC().Truncate(time.Second)
			if endedAt.After(now) {
				endedAt = now.UTC().Truncate(time.Second)
			}
			if !endedAt.After(active.StartsAt) || endedAt.Before(active.UpdatedAt) {
				slog.Debug("ignoring stale tracker event observation", "tracker_slug", tracker.Slug, "kind", kind, "polled_at", polledAt, "event_updated_at", active.UpdatedAt)
				return nil, nil, nil
			}
			active.EndsAt = endedAt
			active.EndsAtEstimated = false
			if err := s.repo.Update(ctx, active); err != nil {
				return nil, nil, err
			}
			changed, err := s.repo.UpdateState(ctx, active.ID, active.State, domain.EndedEventState)
			if err != nil {
				return nil, nil, err
			}
			if !changed {
				return nil, nil, fmt.Errorf("event %d changed state during the update, retry: %w", active.ID, domain.ErrConflict)
			}
			from := active.State
			active.State = domain.EndedEventState
			return &domain.TrackerEventChange{Event: *active, From: from}, nil, nil
		}
		return nil, &domain.Notification{
			TrackerSlug: &tracker.Slug,
			Type:        domain.InfoNotif,
			Title:       fmt.Sprintf("Event no longer detected on %s", tracker.Name),
			Message:     fmt.Sprintf("The %s event is saved as running until %s, but the tracker no longer shows it", kindName, active.EndsAt.UTC().Format(time.DateTime)),
			Actions: []domain.NotificationAction{
				{
					Label:  "End Now",
					Style:  domain.PrimaryStyle,
					Action: domain.NewEndTrackerEventFunction(active.ID),
				},
			},
			DuplicationKey: new(fmt.Sprintf("tracker_event:%d:not_detected", active.ID)),
		}, nil
	}

	estimated := observation.EndsAt == nil
	if estimated && active != nil && !active.EndsAtEstimated {
		return nil, nil, nil
	}
	var endsAt time.Time
	if estimated {
		endsAt = polledAt.Add(endWindow).UTC().Truncate(time.Second)
	} else {
		endsAt = *observation.EndsAt
	}
	if !endsAt.After(now) {
		slog.Debug("ignoring tracker event observation that has already ended", "tracker_slug", tracker.Slug, "kind", kind, "ends_at", endsAt)
		return nil, nil, nil
	}

	if active != nil && active.EndsAtEstimated == estimated && !endsAt.After(active.EndsAt) {
		if estimated || endsAt.Equal(active.EndsAt) {
			return nil, nil, nil
		}
		return nil, &domain.Notification{
			TrackerSlug: &tracker.Slug,
			Type:        domain.InfoNotif,
			Title:       fmt.Sprintf("Event ends earlier on %s", tracker.Name),
			Message:     fmt.Sprintf("The tracker shows %s ending at %s, saved end is %s", kindName, endsAt.UTC().Format(time.DateTime), active.EndsAt.UTC().Format(time.DateTime)),
			Actions: []domain.NotificationAction{
				{
					Label:  "Update End Time",
					Style:  domain.PrimaryStyle,
					Action: domain.NewSetTrackerEventEndFunction(active.ID, endsAt),
				},
			},
			DuplicationKey: new(fmt.Sprintf("tracker_event:%d:earlier_end", active.ID)),
		}, nil
	}

	merged := &domain.TrackerEvent{
		TrackerSlug:     tracker.Slug,
		Kind:            kind,
		StartsAt:        polledAt.UTC().Truncate(time.Second),
		EndsAt:          endsAt,
		EndsAtEstimated: estimated,
	}
	if active != nil {
		merged.StartsAt = active.StartsAt
	}
	mergeable, err := s.repo.ListMergeable(ctx, tracker.Slug, kind, merged.StartsAt, merged.EndsAt)
	if err != nil {
		return nil, nil, err
	}
	for _, e := range mergeable {
		if e.StartsAt.Before(merged.StartsAt) {
			merged.StartsAt = e.StartsAt
		}
		if !e.EndsAtEstimated && (merged.EndsAtEstimated || e.EndsAt.After(merged.EndsAt)) {
			merged.EndsAt = e.EndsAt
			merged.EndsAtEstimated = false
		}
	}
	merged.State = merged.StateAt(now)
	if err := merged.Validate(); err != nil {
		return nil, nil, err
	}

	if len(mergeable) == 0 {
		if err := s.repo.Create(ctx, merged); err != nil {
			return nil, nil, err
		}
		change := &domain.TrackerEventChange{Event: *merged}
		if !merged.EndsAtEstimated {
			return change, nil, nil
		}
		return change, &domain.Notification{
			TrackerSlug: &tracker.Slug,
			Type:        domain.InfoNotif,
			Title:       fmt.Sprintf("Event started on %s", tracker.Name),
			Message:     fmt.Sprintf("The tracker shows %s running, but not when it ends. Set the end date if you know it", kindName),
			Actions: []domain.NotificationAction{
				{
					Label: "Set End Date",
					Style: domain.PrimaryStyle,
					Link:  fmt.Sprintf("/trackers/%s?event=%d", url.PathEscape(tracker.Slug), merged.ID),
				},
			},
			DuplicationKey: new(fmt.Sprintf("tracker_event:%d:needs_end", merged.ID)),
		}, nil
	}

	kept := mergeable[0]
	for _, e := range mergeable[1:] {
		if err := s.repo.Delete(ctx, e.ID); err != nil {
			return nil, nil, err
		}
	}
	merged.ID = kept.ID
	if err := s.repo.Update(ctx, merged); err != nil {
		return nil, nil, err
	}
	if merged.State != kept.State {
		changed, err := s.repo.UpdateState(ctx, kept.ID, kept.State, merged.State)
		if err != nil {
			return nil, nil, err
		}
		if !changed {
			return nil, nil, fmt.Errorf("event %d changed state during the update, retry: %w", kept.ID, domain.ErrConflict)
		}
	}
	return &domain.TrackerEventChange{Event: *merged, From: kept.State}, nil, nil
}

func (s *TrackerEventService) GetActionType() domain.ActionType {
	return domain.TrackerEventAction
}

func (s *TrackerEventService) Execute(ctx context.Context, action *domain.Action) error {
	id, endsAt, triggerEvents, err := parseTrackerEventAction(action)
	if err != nil {
		return err
	}
	event, err := s.repo.Get(ctx, id)
	if err != nil {
		return err
	}
	switch action.Target {
	case domain.SetTrackerEventEnd:
		event.EndsAt = endsAt
	case domain.EndTrackerEvent:
		now := time.Now().UTC().Truncate(time.Second)
		if event.EndsAt.After(now) {
			event.EndsAt = now
		}
	}
	return s.Update(ctx, event, triggerEvents)
}

func (s *TrackerEventService) Validate(ctx context.Context, action *domain.Action) error {
	_, _, _, err := parseTrackerEventAction(action)
	return err
}

func parseTrackerEventAction(action *domain.Action) (int64, time.Time, bool, error) {
	if action.Type != domain.TrackerEventAction {
		return 0, time.Time{}, false, domain.ErrBadAction
	}
	id, err := strconv.ParseInt(action.Payload["event_id"], 10, 64)
	if err != nil {
		return 0, time.Time{}, false, fmt.Errorf("event_id: %w: %w", domain.ErrBadAction, err)
	}
	triggerEvents, err := strconv.ParseBool(action.Payload["trigger_events"])
	if err != nil {
		return 0, time.Time{}, false, fmt.Errorf("trigger_events: %w: %w", domain.ErrBadAction, err)
	}
	var endsAt time.Time
	switch action.Target {
	case domain.SetTrackerEventEnd:
		endsAt, err = time.Parse(time.RFC3339, action.Payload["ends_at"])
		if err != nil {
			return 0, time.Time{}, false, fmt.Errorf("ends_at: %w: %w", domain.ErrBadAction, err)
		}
	case domain.EndTrackerEvent:
	default:
		return 0, time.Time{}, false, fmt.Errorf("unknown tracker event action %q: %w", action.Target, domain.ErrBadAction)
	}
	return id, endsAt, triggerEvents, nil
}

func (s *TrackerEventService) afterStateChange(ctx context.Context, event *domain.TrackerEvent, from domain.TrackerEventState, react bool) {
	s.events.Broadcast(domain.NewTrackerEventEvent(event.TrackerSlug))
	if !react || event.State == from || event.State == domain.ScheduledEventState {
		return
	}
	err := s.evaluator.EvaluateTrackerEvent(ctx, event.TrackerSlug, domain.TrackerEventChange{Event: *event, From: from})
	if err != nil {
		slog.Warn("failed to run automations for tracker event", "event_id", event.ID, "tracker_slug", event.TrackerSlug, "from", from, "to", event.State, "error", err)
	}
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
